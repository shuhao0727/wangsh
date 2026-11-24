import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { DrawExamResponse, QuestionGradeResult, SaveDraftPayload, SaveDraftResponse } from "@/services/it/exam";
import ITExamPage from "./ITExamPage";
import { loadAllTabSessions, saveTabSession, type SessionTabKey } from "./itExam/sessionStore";

const mockShowMessage = vi.hoisted(() => ({
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

const mockItExamApi = vi.hoisted(() => ({
  getOverview: vi.fn(),
  getMyRecords: vi.fn(),
  getActiveAttempt: vi.fn(),
  getAttemptDetail: vi.fn(),
  submitAttempt: vi.fn(),
  saveDraft: vi.fn(),
  discardAttempt: vi.fn(),
  draw: vi.fn(),
  checkQuestion: vi.fn(),
  uploadGradeOffice: vi.fn(),
  resolveWrongBookItem: vi.fn(),
}));

vi.mock("@hooks/useAuth", () => ({
  default: () => ({
    user: { id: 101, username: "stu101", role_code: "student" },
    isLoggedIn: () => true,
  }),
}));

vi.mock("@/lib/toast", () => ({
  showMessage: mockShowMessage,
}));

vi.mock("@/services/it/exam", () => ({
  itExamApi: mockItExamApi,
}));

const SAMPLE_QUESTION = {
  id: 1,
  section_type: "choice" as const,
  question_type: "single" as const,
  title: "局域网缩写",
  knowledge_tag: "1. 网络基础",
  difficulty: 2,
  score: 2,
  stem_md: "局域网英文缩写是？",
  options_json: [
    { label: "A", text: "LAN" },
    { label: "B", text: "WAN" },
  ],
  source_refs: [],
  appear_count: 1,
  has_asset: false,
  blank_labels: [],
};

const BASE_OVERVIEW = {
  bank_stats: {
    choice: 100,
    operation: 20,
    op_python: 10,
    op_excel: 5,
    op_access: 5,
    comprehensive: 10,
    total_unique: 130,
    total_raw_appearances: 200,
  },
  knowledge_points: [],
  papers: [],
  student_summary: {
    practiced_questions: 10,
    wrong_book_count: 1,
    mock_attempt_count: 1,
    best_mock_score: 76,
    avg_mock_score: 76,
  },
  active_mock_attempt: null,
  active_drafts: {},
  active_attempt_ids: [] as number[],
};

function createDeferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("ITExamPage timer sync, pre-refresh draft flush, and stale autosave protection", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.clear();
    mockItExamApi.getMyRecords.mockResolvedValue({ attempts: [], module_mastery: [], wrong_book: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("displays server-authoritative 00:52 instead of stale localStorage 44:23 on mock reload", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    const startedAt = new Date(now.getTime() - (44 * 60 + 8) * 1000).toISOString();

    // Pre-seed localStorage with stale elapsedSec = 37 (would render 44:23 without server resync)
    saveTabSession("101", "mock", {
      session: {
        attempt_id: 901,
        mode: "mock_paper",
        title: "2026 模拟套卷 501",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 37,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 37,
      savedAt: now.getTime() - 10_000,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_mock_attempt: {
        attempt_id: 901,
        mode: "mock_paper",
        title: "2026 模拟套卷 501",
        total_questions: 1,
        answered_count: 0,
        duration_seconds: 2648,
        elapsed_seconds: 2648,
        duration_minutes: 45,
        remaining_seconds: 52,
        draft_revision: 0,
        started_at: startedAt,
      },
      active_drafts: {
        mock: {
          attempt_id: 901,
          mode: "mock_paper",
          title: "2026 模拟套卷 501",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 2648,
          elapsed_seconds: 2648,
          duration_minutes: 45,
          remaining_seconds: 52,
          draft_revision: 0,
          started_at: startedAt,
        },
      },
      active_attempt_ids: [901],
    });

    mockItExamApi.getActiveAttempt.mockResolvedValue({
      attempt_id: 901,
      mode: "mock_paper",
      title: "2026 模拟套卷 501",
      total_score: 100,
      duration_minutes: 45,
      elapsed_seconds: 2648,
      remaining_seconds: 52,
      started_at: startedAt,
      draft_revision: 0,
      questions: [SAMPLE_QUESTION],
      draft_answers: {},
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    // Flush microtasks for overview + getActiveAttempt
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("00:52")).toBeInTheDocument();
    expect(screen.queryByText("44:23")).not.toBeInTheDocument();

    // Advance wall clock by 5 seconds -> must count down to 00:47
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByText("00:47")).toBeInTheDocument();
  });

  it("uploads pre-refresh local unsaved answers on the next autosave round after reload", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    const startedAt = new Date(now.getTime() - 120 * 1000).toISOString();

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_mock_attempt: {
        attempt_id: 902,
        mode: "mock_paper",
        title: "2026 模拟套卷 502",
        total_questions: 1,
        answered_count: 0,
        duration_seconds: 120,
        elapsed_seconds: 120,
        duration_minutes: 45,
        remaining_seconds: 2580,
        draft_revision: 0,
        started_at: startedAt,
      },
      active_drafts: {
        mock: {
          attempt_id: 902,
          mode: "mock_paper",
          title: "2026 模拟套卷 502",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 120,
          elapsed_seconds: 120,
          duration_minutes: 45,
          remaining_seconds: 2580,
          draft_revision: 0,
          started_at: startedAt,
        },
      },
      active_attempt_ids: [902],
    });

    mockItExamApi.getActiveAttempt.mockResolvedValue({
      attempt_id: 902,
      mode: "mock_paper",
      title: "2026 模拟套卷 502",
      total_score: 100,
      duration_minutes: 45,
      elapsed_seconds: 120,
      remaining_seconds: 2580,
      started_at: startedAt,
      draft_revision: 0,
      questions: [SAMPLE_QUESTION],
      draft_answers: {},
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });

    mockItExamApi.saveDraft.mockResolvedValue({
      saved: true,
      applied: true,
      stale: false,
      attempt_id: 902,
      duration_seconds: 126,
      elapsed_seconds: 126,
      remaining_seconds: 2574,
      draft_revision: 1,
    });

    // Step 1: Student has active mock session, selects answer "A", then refreshes BEFORE 6s autosave fires
    saveTabSession("101", "mock", {
      session: {
        attempt_id: 902,
        mode: "mock_paper",
        title: "2026 模拟套卷 502",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 120,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 120,
      savedAt: now.getTime(),
    });

    const firstRender = render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // Click option A (LAN)
    fireEvent.click(screen.getByText("LAN"));
    expect(mockItExamApi.saveDraft).not.toHaveBeenCalled();

    // Simulate page refresh before 6s autosave fires
    firstRender.unmount();

    // Step 2: Page reloads (fresh component instance, dirtyTabsRef starts empty in memory)
    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // Next autosave round (6 seconds) MUST upload the pre-refresh local answer "A"
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    const [attemptIdArg, payloadArg] = mockItExamApi.saveDraft.mock.calls[0];
    expect(attemptIdArg).toBe(902);
    expect(payloadArg.answers).toEqual({ "1": "A" });
    expect(payloadArg.base_revision).toBe(0);
    expect(typeof payloadArg.client_seq).toBe("number");
    expect(payloadArg.client_seq).toBeGreaterThanOrEqual(1);
    expect(loadAllTabSessions("101").mock?.answers).toEqual({ "1": "A" });
  });

  it("aborts/supersedes stale in-flight autosave when user confirms newer answer and propagates updated draft_revision", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    saveTabSession("101", "choice", {
      session: {
        attempt_id: 903,
        mode: "choice",
        title: "选择题专项",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 5,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 5,
      savedAt: now.getTime(),
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        choice: {
          attempt_id: 903,
          mode: "choice",
          title: "选择题专项",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 5,
          elapsed_seconds: 5,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 0,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [903],
    });

    mockItExamApi.getActiveAttempt.mockResolvedValue({
      attempt_id: 903,
      mode: "choice",
      title: "选择题专项",
      total_score: 2,
      duration_minutes: 0,
      elapsed_seconds: 5,
      remaining_seconds: null,
      draft_revision: 0,
      questions: [SAMPLE_QUESTION],
      draft_answers: {},
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });

    const firstSaveDeferred = createDeferred<{
      saved: boolean;
      applied: boolean;
      stale: boolean;
      attempt_id: number;
      duration_seconds: number;
      draft_revision: number;
    }>();
    const capturedSignals: Array<AbortSignal | undefined> = [];

    mockItExamApi.saveDraft
      .mockImplementationOnce((_id: number, _payload: unknown, opts?: { signal?: AbortSignal }) => {
        capturedSignals.push(opts?.signal);
        return firstSaveDeferred.promise;
      })
      .mockImplementationOnce((_id: number, _payload: unknown, opts?: { signal?: AbortSignal }) => {
        capturedSignals.push(opts?.signal);
        return Promise.resolve({
          saved: true,
          applied: true,
          stale: false,
          attempt_id: 903,
          duration_seconds: 20,
          draft_revision: 2,
        });
      });

    mockItExamApi.checkQuestion.mockResolvedValue({
      question_id: 1,
      section_type: "choice",
      question_type: "single",
      earned_score: 2,
      max_score: 2,
      is_correct: true,
      feedback: "回答正确",
      analysis_md: "",
      draft_revision: 1,
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=choice"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // User selects wrong option B -> triggers autosave R1 after 6s (stays in flight!)
    fireEvent.click(screen.getByText("WAN"));
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    expect(mockItExamApi.saveDraft.mock.calls[0][1].answers).toEqual({ "1": "B" });
    expect(mockItExamApi.saveDraft.mock.calls[0][1].base_revision).toBe(0);
    expect(capturedSignals[0]?.aborted).toBe(false);

    // While R1 is still in flight, user changes to A (LAN) and clicks "立即判分并看解析"
    fireEvent.click(screen.getByText("LAN"));
    expect(capturedSignals[0]?.aborted).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /立即判分并看解析/ }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.checkQuestion).toHaveBeenCalledWith(
      1,
      "A",
      903,
      expect.objectContaining({ base_revision: 0 }),
    );

    // Late R1 response arrives claiming stale; must NOT overwrite local answer "A" or regress serverDraftRevision
    firstSaveDeferred.resolve({
      saved: false,
      applied: false,
      stale: true,
      attempt_id: 903,
      duration_seconds: 11,
      draft_revision: 1,
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(loadAllTabSessions("101").choice?.answers).toEqual({ "1": "A" });

    // Now user intentionally edits again after confirmation (to B) and triggers autosave -> MUST send base_revision = 1 and higher client_seq
    fireEvent.click(screen.getByText("WAN"));
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(2);
    const secondPayload = mockItExamApi.saveDraft.mock.calls[1][1];
    expect(secondPayload.answers).toEqual({ "1": "B" });
    expect(secondPayload.base_revision).toBe(1);
    expect(secondPayload.client_seq).toBeGreaterThan(mockItExamApi.saveDraft.mock.calls[0][1].client_seq);
  });

  it("handles tab sleep without drift on visibilitychange and preserves legacy localStorage unsaved answers", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);
    const startedAt = new Date(now.getTime() - (44 * 60 + 8) * 1000).toISOString();

    // Legacy localStorage format (no cloudDirty / no dirtyAnswerKeys / stale elapsedSec=37) with unsaved answer "A"
    saveTabSession("101", "mock", {
      session: {
        attempt_id: 904,
        mode: "mock_paper",
        title: "2026 模拟套卷 504",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 37,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: { "1": "A" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 37,
      savedAt: now.getTime() - 10_000,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_mock_attempt: {
        attempt_id: 904,
        mode: "mock_paper",
        title: "2026 模拟套卷 504",
        total_questions: 1,
        answered_count: 0,
        duration_seconds: 2648,
        elapsed_seconds: 2648,
        duration_minutes: 45,
        remaining_seconds: 52,
        draft_revision: 0,
        started_at: startedAt,
      },
      active_drafts: {
        mock: {
          attempt_id: 904,
          mode: "mock_paper",
          title: "2026 模拟套卷 504",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 2648,
          elapsed_seconds: 2648,
          duration_minutes: 45,
          remaining_seconds: 52,
          draft_revision: 0,
          started_at: startedAt,
        },
      },
      active_attempt_ids: [904],
    });

    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 904,
        mode: "mock_paper",
        title: "2026 模拟套卷 504",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 2648,
        remaining_seconds: 52,
        started_at: startedAt,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockResolvedValueOnce({
        attempt_id: 904,
        mode: "mock_paper",
        title: "2026 模拟套卷 504",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 2668,
        remaining_seconds: 32,
        started_at: startedAt,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      });

    mockItExamApi.saveDraft.mockResolvedValue({
      saved: true,
      applied: true,
      stale: false,
      attempt_id: 904,
      duration_seconds: 2674,
      elapsed_seconds: 2674,
      remaining_seconds: 26,
      draft_revision: 1,
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("00:52")).toBeInTheDocument();

    // Simulate 20s OS sleep without setInterval ticks, then browser tab wakes up
    vi.setSystemTime(new Date(now.getTime() + 20_000));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText("00:32")).toBeInTheDocument();
    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledTimes(2);

    // Next 6s autosave uploads the recovered legacy local answer "A"
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    expect(mockItExamApi.saveDraft.mock.calls[0][1].answers).toEqual({ "1": "A" });
  });

  it("retries with fresh base_revision on next autosave when backend returns stale: true", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    saveTabSession("101", "mock", {
      session: {
        attempt_id: 905,
        mode: "mock_paper",
        title: "2026 模拟套卷 505",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 100,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 100,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 905,
          mode: "mock_paper",
          title: "2026 模拟套卷 505",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 100,
          elapsed_seconds: 100,
          duration_minutes: 45,
          remaining_seconds: 2600,
          draft_revision: 0,
          started_at: new Date(now.getTime() - 100_000).toISOString(),
        },
      },
      active_attempt_ids: [905],
    });
    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 905,
        mode: "mock_paper",
        title: "2026 模拟套卷 505",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 100,
        remaining_seconds: 2600,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockResolvedValueOnce({
        attempt_id: 905,
        mode: "mock_paper",
        title: "2026 模拟套卷 505",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 900,
        remaining_seconds: 1800,
        draft_revision: 3,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      });

    mockItExamApi.saveDraft
      .mockResolvedValueOnce({
        saved: false,
        applied: false,
        stale: true,
        reason: "stale_revision",
        attempt_id: 905,
        duration_seconds: 900,
        elapsed_seconds: 900,
        remaining_seconds: 1800,
        draft_revision: 3,
      })
      .mockResolvedValueOnce({
        saved: true,
        applied: true,
        stale: false,
        attempt_id: 905,
        duration_seconds: 906,
        elapsed_seconds: 906,
        remaining_seconds: 1794,
        draft_revision: 4,
      });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    fireEvent.click(screen.getByText("LAN"));

    // First autosave receives stale: true with draft_revision: 3 and remaining_seconds: 1800 (30:00)
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    expect(mockItExamApi.saveDraft.mock.calls[0][1].base_revision).toBe(0);
    expect(screen.getByText("30:00")).toBeInTheDocument();

    // Next autosave MUST retry automatically with updated base_revision: 3
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(2);
    expect(mockItExamApi.saveDraft.mock.calls[1][1].base_revision).toBe(3);
    expect(mockItExamApi.saveDraft.mock.calls[1][1].answers).toEqual({ "1": "A" });
  });

  it("displays 00:52 when resuming an active mock exam from MockExamHub without local cache", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);
    const startedAt = new Date(now.getTime() - (44 * 60 + 8) * 1000).toISOString();

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_mock_attempt: {
        attempt_id: 906,
        mode: "mock_paper",
        title: "2026 模拟套卷 506",
        total_questions: 1,
        answered_count: 1,
        duration_seconds: 2648,
        elapsed_seconds: 2648,
        duration_minutes: 45,
        remaining_seconds: 52,
        draft_revision: 2,
        started_at: startedAt,
      },
      active_drafts: {
        mock: {
          attempt_id: 906,
          mode: "mock_paper",
          title: "2026 模拟套卷 506",
          total_questions: 1,
          answered_count: 1,
          duration_seconds: 2648,
          elapsed_seconds: 2648,
          duration_minutes: 45,
          remaining_seconds: 52,
          draft_revision: 2,
          started_at: startedAt,
        },
      },
      active_attempt_ids: [906],
    });
    mockItExamApi.getActiveAttempt.mockResolvedValue({
      attempt_id: 906,
      mode: "mock_paper",
      title: "2026 模拟套卷 506",
      total_score: 100,
      duration_minutes: 45,
      elapsed_seconds: 2648,
      remaining_seconds: 52,
      started_at: startedAt,
      draft_revision: 2,
      questions: [SAMPLE_QUESTION],
      draft_answers: { "1": "A" },
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole("button", { name: /继续作答/ }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.getActiveAttempt).toHaveBeenNthCalledWith(1, "mock", 906);
    expect(screen.getByText("00:52")).toBeInTheDocument();
    expect(screen.queryByText("44:23")).not.toBeInTheDocument();
  });

  it("Bug 1 (C-2): stale rejection triggers resync, adopts server confirmed answer A, and never overwrites with stale local B", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    saveTabSession("101", "choice", {
      session: {
        attempt_id: 910,
        mode: "choice",
        title: "选择题专项",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 10,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: { "1": "B" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 10,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: true,
      dirtyAnswerKeys: ["1"],
      lastSyncedAnswers: {},
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        choice: {
          attempt_id: 910,
          mode: "choice",
          title: "选择题专项",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 10,
          elapsed_seconds: 10,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 0,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [910],
    });

    const confirmedGrade = {
      question_id: 1,
      section_type: "choice",
      question_type: "single",
      earned_score: 2,
      max_score: 2,
      is_correct: true,
      feedback: "回答正确",
      analysis_md: "LAN 为局域网。",
    };

    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 910,
        mode: "choice",
        title: "选择题专项",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 10,
        remaining_seconds: null,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockResolvedValueOnce({
        attempt_id: 910,
        mode: "choice",
        title: "选择题专项",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 16,
        remaining_seconds: null,
        draft_revision: 1,
        questions: [SAMPLE_QUESTION],
        draft_answers: { "1": "A" },
        graded_items: { "1": confirmedGrade },
        flagged_ids: [],
        current_index: 0,
      });

    mockItExamApi.saveDraft.mockResolvedValueOnce({
      saved: false,
      applied: false,
      stale: true,
      reason: "stale_revision",
      attempt_id: 910,
      duration_seconds: 16,
      elapsed_seconds: 16,
      remaining_seconds: null,
      draft_revision: 1,
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=choice"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledTimes(1);

    // First 6s autosave gets stale: true -> MUST NOT blindly advance rev; MUST force resyncActiveAttempt
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    expect(mockItExamApi.saveDraft.mock.calls[0][1].base_revision).toBe(0);
    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledTimes(2);

    const synced = loadAllTabSessions("101").choice;
    expect(synced?.answers).toEqual({ "1": "A" });
    expect(synced?.grades?.[1]?.earned_score).toBe(2);
    expect(synced?.serverDraftRevision).toBe(1);
    expect(synced?.cloudDirty).toBe(false);
    expect(synced?.dirtyAnswerKeys).toEqual([]);

    // Subsequent autosave ticks MUST NOT retry with stale local "B"
    await act(async () => {
      vi.advanceTimersByTime(12000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    expect(loadAllTabSessions("101").choice?.answers).toEqual({ "1": "A" });
  });

  it("Bug 1 (C-1): stale resync adopts confirmed Q1 from server while keeping local unsaved Q2 dirty for clean retry", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    const SECOND_QUESTION = {
      ...SAMPLE_QUESTION,
      id: 2,
      title: "HTTP 默认端口",
      stem_md: "HTTP 默认端口是？",
      options_json: [
        { label: "C", text: "80" },
        { label: "D", text: "443" },
      ],
    };

    saveTabSession("101", "choice", {
      session: {
        attempt_id: 911,
        mode: "choice",
        title: "选择题专项",
        total_score: 4,
        duration_minutes: 0,
        elapsed_seconds: 10,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION, SECOND_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: { "1": "B", "2": "C" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 10,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: true,
      dirtyAnswerKeys: ["1", "2"],
      lastSyncedAnswers: {},
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        choice: {
          attempt_id: 911,
          mode: "choice",
          title: "选择题专项",
          total_questions: 2,
          answered_count: 0,
          duration_seconds: 10,
          elapsed_seconds: 10,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 0,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [911],
    });

    const confirmedQ1 = {
      question_id: 1,
      section_type: "choice",
      question_type: "single",
      earned_score: 2,
      max_score: 2,
      is_correct: true,
      feedback: "回答正确",
      analysis_md: "",
    };

    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 911,
        mode: "choice",
        title: "选择题专项",
        total_score: 4,
        duration_minutes: 0,
        elapsed_seconds: 10,
        remaining_seconds: null,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION, SECOND_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockResolvedValueOnce({
        attempt_id: 911,
        mode: "choice",
        title: "选择题专项",
        total_score: 4,
        duration_minutes: 0,
        elapsed_seconds: 16,
        remaining_seconds: null,
        draft_revision: 1,
        questions: [SAMPLE_QUESTION, SECOND_QUESTION],
        draft_answers: { "1": "A" },
        graded_items: { "1": confirmedQ1 },
        flagged_ids: [],
        current_index: 0,
      });

    mockItExamApi.saveDraft
      .mockResolvedValueOnce({
        saved: false,
        applied: false,
        stale: true,
        reason: "stale_revision",
        attempt_id: 911,
        duration_seconds: 16,
        elapsed_seconds: 16,
        remaining_seconds: null,
        draft_revision: 1,
      })
      .mockResolvedValueOnce({
        saved: true,
        applied: true,
        stale: false,
        attempt_id: 911,
        duration_seconds: 22,
        elapsed_seconds: 22,
        remaining_seconds: null,
        draft_revision: 2,
      });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=choice"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // First 6s save gets stale -> forced resync merges Q1="A" from server + preserves Q2="C" locally
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const merged = loadAllTabSessions("101").choice;
    expect(merged?.answers).toEqual({ "1": "A", "2": "C" });
    expect(merged?.grades?.[1]?.earned_score).toBe(2);
    expect(merged?.serverDraftRevision).toBe(1);
    expect(merged?.dirtyAnswerKeys).toEqual(["2"]);
    expect(merged?.cloudDirty).toBe(true);

    // Next 6s retry sends base_revision=1 with Q1="A" (server confirmed) and Q2="C" (local edit)
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(2);
    expect(mockItExamApi.saveDraft.mock.calls[1][1].base_revision).toBe(1);
    expect(mockItExamApi.saveDraft.mock.calls[1][1].answers).toEqual({ "1": "A", "2": "C" });
  });

  it("Bug 2 (B-2-CRACK): overview never mutates serverDraftRevision before /attempts/active returns so server newer answer wins", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    saveTabSession("101", "choice", {
      session: {
        attempt_id: 912,
        mode: "choice",
        title: "选择题专项",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 10,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: { "1": "B" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 10,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: true,
      dirtyAnswerKeys: ["1"],
      lastSyncedAnswers: {},
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        choice: {
          attempt_id: 912,
          mode: "choice",
          title: "选择题专项",
          total_questions: 1,
          answered_count: 1,
          duration_seconds: 25,
          elapsed_seconds: 25,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 2,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [912],
    });

    const activeDeferred = createDeferred<{
      attempt_id: number;
      mode: string;
      title: string;
      total_score: number;
      duration_minutes: number;
      elapsed_seconds: number;
      remaining_seconds: null;
      draft_revision: number;
      questions: typeof SAMPLE_QUESTION[];
      draft_answers: Record<string, string>;
      graded_items: Record<string, unknown>;
      flagged_ids: number[];
      current_index: number;
    }>();
    mockItExamApi.getActiveAttempt.mockReturnValue(activeDeferred.promise);

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=choice"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    // Overview resolves, but /attempts/active is still in flight: serverDraftRevision MUST remain 0 (not 2!)
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledTimes(1);
    expect(loadAllTabSessions("101").choice?.serverDraftRevision).toBe(0);

    // Now /attempts/active returns rev=2 with server answer "A"
    activeDeferred.resolve({
      attempt_id: 912,
      mode: "choice",
      title: "选择题专项",
      total_score: 2,
      duration_minutes: 0,
      elapsed_seconds: 25,
      remaining_seconds: null,
      draft_revision: 2,
      questions: [SAMPLE_QUESTION],
      draft_answers: { "1": "A" },
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const afterMerge = loadAllTabSessions("101").choice;
    expect(afterMerge?.answers).toEqual({ "1": "A" });
    expect(afterMerge?.serverDraftRevision).toBe(2);
    expect(afterMerge?.cloudDirty).toBe(false);

    // Advance 6s: stale local "B" MUST NEVER be pushed over server "A"
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockItExamApi.saveDraft).not.toHaveBeenCalled();
  });

  it("Bug 5 (A-3): switching from an idle tab to mock renders live countdown immediately with zero stale flash", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const t0 = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(t0);
    const startedAt = new Date(t0.getTime() - (43 * 60) * 1000).toISOString();

    saveTabSession("101", "mock", {
      session: {
        attempt_id: 913,
        mode: "mock_paper",
        title: "2026 模拟套卷 513",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 2580,
        remaining_seconds: 120,
        started_at: startedAt,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 2580,
      savedAt: t0.getTime(),
      serverElapsedSec: 2580,
      serverRemainingSec: 120,
      timerSyncedAt: t0.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 913,
          mode: "mock_paper",
          title: "2026 模拟套卷 513",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 2580,
          elapsed_seconds: 2580,
          duration_minutes: 45,
          remaining_seconds: 120,
          draft_revision: 0,
          started_at: startedAt,
        },
      },
      active_attempt_ids: [913],
    });
    mockItExamApi.getActiveAttempt.mockResolvedValue({
      attempt_id: 913,
      mode: "mock_paper",
      title: "2026 模拟套卷 513",
      total_score: 100,
      duration_minutes: 45,
      elapsed_seconds: 2580,
      remaining_seconds: 120,
      started_at: startedAt,
      draft_revision: 0,
      questions: [SAMPLE_QUESTION],
      draft_answers: {},
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });

    // Mount on idle "knowledge" tab where the 1s timer interval is NOT running
    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=knowledge"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // 30 seconds elapse while sitting on idle knowledge tab (no interval ticks)
    vi.setSystemTime(new Date(t0.getTime() + 30_000));

    // Switch to mock tab -> MUST render 01:30 immediately on the very first frame (no 02:00 flash!)
    fireEvent.click(screen.getByRole("button", { name: /模拟考场/ }));

    expect(screen.getByText("01:30")).toBeInTheDocument();
    expect(screen.queryByText("02:00")).not.toBeInTheDocument();
  });

  it("Bug 6 (D-2): visibilitychange reconciles server-settled mock exam when /attempts/active returns null or mismatched attempt_id", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);
    const startedAt = new Date(now.getTime() - 600_000).toISOString();

    saveTabSession("101", "mock", {
      session: {
        attempt_id: 914,
        mode: "mock_paper",
        title: "2026 模拟套卷 514",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 600,
        remaining_seconds: 2100,
        started_at: startedAt,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: { "1": "A" },
      },
      currentIndex: 0,
      answers: { "1": "A" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 600,
      savedAt: now.getTime(),
      serverElapsedSec: 600,
      serverRemainingSec: 2100,
      timerSyncedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 914,
          mode: "mock_paper",
          title: "2026 模拟套卷 514",
          total_questions: 1,
          answered_count: 1,
          duration_seconds: 600,
          elapsed_seconds: 600,
          duration_minutes: 45,
          remaining_seconds: 2100,
          draft_revision: 0,
          started_at: startedAt,
        },
      },
      active_attempt_ids: [914],
    });

    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 914,
        mode: "mock_paper",
        title: "2026 模拟套卷 514",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 600,
        remaining_seconds: 2100,
        started_at: startedAt,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: { "1": "A" },
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockResolvedValueOnce(null);

    mockItExamApi.getAttemptDetail.mockResolvedValue({
      attempt_id: 914,
      title: "2026 模拟套卷 514",
      mode: "mock_paper",
      paper_code: "514",
      earned_score: 2,
      total_score: 2,
      duration_seconds: 2700,
      ai_summary: "【已超时自动按截止前云端草稿结算】表现优异",
      section_breakdown: { choice: { earned: 2, total: 2 } },
      submitted_at: new Date(now.getTime() + 2100_000).toISOString(),
      items: [
        {
          order: 1,
          question: SAMPLE_QUESTION,
          student_answer: "A",
          grade: {
            question_id: 1,
            section_type: "choice",
            question_type: "single",
            earned_score: 2,
            max_score: 2,
            is_correct: true,
            feedback: "回答正确",
            analysis_md: "",
          },
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getAllByRole("button", { name: /交卷评分/ }).length).toBeGreaterThan(0);

    // Tab wakes up after server auto-settled attempt 914 -> /attempts/active returns null -> must reconcile!
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledTimes(2);
    expect(mockItExamApi.getAttemptDetail).toHaveBeenCalledWith(914);
    expect(screen.queryAllByRole("button", { name: /交卷评分/ })).toHaveLength(0);
    expect(mockShowMessage.warning).toHaveBeenCalled();
  });

  it("Bug 6 (D-2 mismatched attempt_id): visibilitychange reconciles when /attempts/active returns a different attempt_id", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);
    const startedAt = new Date(now.getTime() - 300_000).toISOString();

    saveTabSession("101", "mock", {
      session: {
        attempt_id: 915,
        mode: "mock_paper",
        title: "2026 模拟套卷 515",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 300,
        remaining_seconds: 2400,
        started_at: startedAt,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 300,
      savedAt: now.getTime(),
      serverElapsedSec: 300,
      serverRemainingSec: 2400,
      timerSyncedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 915,
          mode: "mock_paper",
          title: "2026 模拟套卷 515",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 300,
          elapsed_seconds: 300,
          duration_minutes: 45,
          remaining_seconds: 2400,
          draft_revision: 0,
          started_at: startedAt,
        },
      },
      active_attempt_ids: [915],
    });

    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 915,
        mode: "mock_paper",
        title: "2026 模拟套卷 515",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 300,
        remaining_seconds: 2400,
        started_at: startedAt,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockResolvedValueOnce({
        attempt_id: 999,
        mode: "mock_paper",
        title: "2026 新模拟套卷 999",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 10,
        remaining_seconds: 2690,
        started_at: now.toISOString(),
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      });

    mockItExamApi.getAttemptDetail.mockRejectedValue({
      response: { status: 400, data: { detail: "该答卷已放弃，无法复盘" } },
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getAllByRole("button", { name: /交卷评分/ }).length).toBeGreaterThan(0);

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.getAttemptDetail).toHaveBeenCalledWith(915);
    expect(screen.queryAllByRole("button", { name: /交卷评分/ })).toHaveLength(0);
    expect(loadAllTabSessions("101").mock).toBeUndefined();
  });

  it("NEW-1: checkQuestion with jumped/stale draft_revision keeps local serverDraftRevision until forced resync fetches unseen writes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    const Q2 = { ...SAMPLE_QUESTION, id: 2, title: "HTTP端口", stem_md: "HTTP 端口？" };
    saveTabSession("101", "choice", {
      session: {
        attempt_id: 920,
        mode: "choice",
        title: "选择题专项",
        total_score: 4,
        duration_minutes: 0,
        elapsed_seconds: 5,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION, Q2],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: { "1": "A" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 5,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: true,
      dirtyAnswerKeys: ["1"],
      lastSyncedAnswers: {},
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        choice: {
          attempt_id: 920,
          mode: "choice",
          title: "选择题专项",
          total_questions: 2,
          answered_count: 0,
          duration_seconds: 5,
          elapsed_seconds: 5,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 0,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [920],
    });

    const resyncAfterCheck = createDeferred<{
      attempt_id: number;
      mode: string;
      title: string;
      total_score: number;
      duration_minutes: number;
      elapsed_seconds: number;
      remaining_seconds: null;
      draft_revision: number;
      questions: typeof SAMPLE_QUESTION[];
      draft_answers: Record<string, string>;
      graded_items: Record<string, unknown>;
      flagged_ids: number[];
      current_index: number;
    }>();

    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 920,
        mode: "choice",
        title: "选择题专项",
        total_score: 4,
        duration_minutes: 0,
        elapsed_seconds: 5,
        remaining_seconds: null,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION, Q2],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockImplementationOnce(() => resyncAfterCheck.promise);

    // 另一标签页期间写入了 rev=1、rev=2，本次验答跳到了 rev=3 且 stale_base_revision=true
    mockItExamApi.checkQuestion.mockResolvedValue({
      question_id: 1,
      section_type: "choice",
      question_type: "single",
      earned_score: 2,
      max_score: 2,
      is_correct: true,
      feedback: "回答正确",
      analysis_md: "",
      draft_revision: 3,
      stale_base_revision: true,
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=choice"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole("button", { name: /立即判分并看解析/ }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.checkQuestion).toHaveBeenCalledWith(
      1,
      "A",
      920,
      expect.objectContaining({ base_revision: 0 }),
    );
    // 在强制 resync 返回前，严禁把 serverDraftRevision 提前跳到 3！
    expect(loadAllTabSessions("101").choice?.serverDraftRevision).toBe(0);
    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledTimes(2);

    // 强制 resync 返回云端完整 rev=3（包含另一标签页写入的 Q2="A"）
    resyncAfterCheck.resolve({
      attempt_id: 920,
      mode: "choice",
      title: "选择题专项",
      total_score: 4,
      duration_minutes: 0,
      elapsed_seconds: 10,
      remaining_seconds: null,
      draft_revision: 3,
      questions: [SAMPLE_QUESTION, Q2],
      draft_answers: { "1": "A", "2": "A" },
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const synced = loadAllTabSessions("101").choice;
    expect(synced?.serverDraftRevision).toBe(3);
    expect(synced?.answers).toEqual({ "1": "A", "2": "A" });
  });

  it("NEW-3: never wipes active local mock session on HTTP 400 still-in-progress or transient 503 during resync", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);
    const startedAt = new Date(now.getTime() - 300_000).toISOString();

    saveTabSession("101", "mock", {
      session: {
        attempt_id: 921,
        mode: "mock_paper",
        title: "2026 模拟套卷 521",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 300,
        remaining_seconds: 2400,
        started_at: startedAt,
        draft_revision: 1,
        questions: [SAMPLE_QUESTION],
        draft_answers: { "1": "A" },
      },
      currentIndex: 0,
      answers: { "1": "A" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 300,
      savedAt: now.getTime(),
      serverElapsedSec: 300,
      serverRemainingSec: 2400,
      timerSyncedAt: now.getTime(),
      serverDraftRevision: 1,
      cloudDirty: false,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 921,
          mode: "mock_paper",
          title: "2026 模拟套卷 521",
          total_questions: 1,
          answered_count: 1,
          duration_seconds: 300,
          elapsed_seconds: 300,
          duration_minutes: 45,
          remaining_seconds: 2400,
          draft_revision: 1,
          started_at: startedAt,
        },
      },
      active_attempt_ids: [921],
    });

    // 首次 mount 同步成功；后续两次 visibilitychange 返回另一场活跃答卷 999 或 null
    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 921,
        mode: "mock_paper",
        title: "2026 模拟套卷 521",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 300,
        remaining_seconds: 2400,
        started_at: startedAt,
        draft_revision: 1,
        questions: [SAMPLE_QUESTION],
        draft_answers: { "1": "A" },
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockResolvedValueOnce({
        attempt_id: 999,
        mode: "mock_paper",
        title: "另一场进行中模考",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 5,
        remaining_seconds: 2695,
        started_at: now.toISOString(),
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockResolvedValueOnce(null);

    // 第 1 次 detail 返回 400（仍在进行中）；第 2 次 detail 返回 503（瞬断）
    mockItExamApi.getAttemptDetail
      .mockRejectedValueOnce({ response: { status: 400, data: { detail: "仅支持复盘已交卷的答卷记录" } } })
      .mockRejectedValueOnce({ response: { status: 503, data: { detail: "Service Unavailable" } } });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    // 场景 1：HTTP 400 仍在进行中 -> 绝不清空本地会话
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockItExamApi.getAttemptDetail).toHaveBeenCalledTimes(1);
    expect(loadAllTabSessions("101").mock?.session.attempt_id).toBe(921);
    expect(loadAllTabSessions("101").mock?.answers).toEqual({ "1": "A" });
    expect(screen.getAllByRole("button", { name: /交卷评分/ }).length).toBeGreaterThan(0);

    // 场景 2：HTTP 503 瞬断 -> 绝不清空本地会话
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockItExamApi.getAttemptDetail).toHaveBeenCalledTimes(2);
    expect(loadAllTabSessions("101").mock?.session.attempt_id).toBe(921);
    expect(loadAllTabSessions("101").mock?.answers).toEqual({ "1": "A" });
    expect(mockShowMessage.warning).not.toHaveBeenCalled();
  });

  it("NEW-5: queues forced resync while another resync is in flight and executes follow-up immediately in finally", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);
    const startedAt = new Date(now.getTime() - 600_000).toISOString();

    saveTabSession("101", "mock", {
      session: {
        attempt_id: 922,
        mode: "mock_paper",
        title: "2026 模拟套卷 522",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 600,
        remaining_seconds: 2100,
        started_at: startedAt,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 600,
      savedAt: now.getTime(),
      serverElapsedSec: 600,
      serverRemainingSec: 2100,
      timerSyncedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 922,
          mode: "mock_paper",
          title: "2026 模拟套卷 522",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 600,
          elapsed_seconds: 600,
          duration_minutes: 45,
          remaining_seconds: 2100,
          draft_revision: 0,
          started_at: startedAt,
        },
      },
      active_attempt_ids: [922],
    });

    const firstResync = createDeferred<Record<string, unknown>>();
    mockItExamApi.getActiveAttempt
      .mockImplementationOnce(() => firstResync.promise)
      .mockResolvedValueOnce({
        attempt_id: 922,
        mode: "mock_paper",
        title: "2026 模拟套卷 522",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 605,
        remaining_seconds: 2095,
        started_at: startedAt,
        draft_revision: 2,
        questions: [SAMPLE_QUESTION],
        draft_answers: { "1": "A" },
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    // 首次 overview 触发 resync #1（仍在飞行中）
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledTimes(1);

    // 在 resync #1 尚未返回时触发 visibilitychange（force: true）-> 排队而非丢弃！
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });
    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledTimes(1);

    // resync #1 返回旧 rev=1 -> finally 立即自动补发 resync #2 并拿到 rev=2 (Q1="A")
    firstResync.resolve({
      attempt_id: 922,
      mode: "mock_paper",
      title: "2026 模拟套卷 522",
      total_score: 2,
      duration_minutes: 45,
      elapsed_seconds: 601,
      remaining_seconds: 2099,
      started_at: startedAt,
      draft_revision: 1,
      questions: [SAMPLE_QUESTION],
      draft_answers: {},
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledTimes(2);
    expect(loadAllTabSessions("101").mock?.serverDraftRevision).toBe(2);
    expect(loadAllTabSessions("101").mock?.answers).toEqual({ "1": "A" });
  });

  it("NEW-7: flushes dirty mock draft within 1s during final 15s countdown and auto-submits latest in-memory answers with base_revision at 00:00", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const t0 = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(t0);
    const startedAt = new Date(t0.getTime() - (45 * 60 - 5) * 1000).toISOString();

    saveTabSession("101", "mock", {
      session: {
        attempt_id: 923,
        mode: "mock_paper",
        title: "2026 模拟套卷 523",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 2695,
        remaining_seconds: 5,
        started_at: startedAt,
        draft_revision: 1,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 2695,
      savedAt: t0.getTime(),
      serverElapsedSec: 2695,
      serverRemainingSec: 5,
      timerSyncedAt: t0.getTime(),
      serverDraftRevision: 1,
      cloudDirty: false,
      lastSyncedAnswers: {},
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 923,
          mode: "mock_paper",
          title: "2026 模拟套卷 523",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 2695,
          elapsed_seconds: 2695,
          duration_minutes: 45,
          remaining_seconds: 5,
          draft_revision: 1,
          started_at: startedAt,
        },
      },
      active_attempt_ids: [923],
    });
    mockItExamApi.getActiveAttempt.mockResolvedValue({
      attempt_id: 923,
      mode: "mock_paper",
      title: "2026 模拟套卷 523",
      total_score: 2,
      duration_minutes: 45,
      elapsed_seconds: 2695,
      remaining_seconds: 5,
      started_at: startedAt,
      draft_revision: 1,
      questions: [SAMPLE_QUESTION],
      draft_answers: {},
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });

    const inFlightUrgentSave = createDeferred<Record<string, unknown>>();
    const capturedSignals: Array<AbortSignal | undefined> = [];
    mockItExamApi.saveDraft
      .mockResolvedValueOnce({
        saved: true,
        applied: true,
        stale: false,
        attempt_id: 923,
        duration_seconds: 2696,
        elapsed_seconds: 2696,
        remaining_seconds: 4,
        draft_revision: 2,
      })
      .mockImplementationOnce((_id: number, _payload: unknown, opts?: { signal?: AbortSignal }) => {
        capturedSignals.push(opts?.signal);
        return inFlightUrgentSave.promise;
      });

    mockItExamApi.submitAttempt.mockResolvedValue({
      attempt_id: 923,
      title: "2026 模拟套卷 523",
      mode: "mock_paper",
      status: "submitted",
      earned_score: 2,
      total_score: 2,
      duration_seconds: 2700,
      ai_summary: "完成",
      section_breakdown: { choice: { earned: 2, total: 2 } },
      graded_items: [
        {
          question_id: 1,
          section_type: "choice",
          question_type: "single",
          earned_score: 2,
          max_score: 2,
          is_correct: true,
          feedback: "正确",
          analysis_md: "",
        },
      ],
      submitted_answers: { "1": "A" },
      auto_settled_timeout: false,
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // 剩余 5s（<= 15s）时选中 B -> 仅需 1000ms（无需等 6000ms）即触发快速暂存上云！
    fireEvent.click(screen.getByText("WAN"));
    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    expect(mockItExamApi.saveDraft.mock.calls[0][1].answers).toEqual({ "1": "B" });

    // 再次点击 A 触发第 2 次快速暂存（保持飞行中），随后倒计时走完到 00:00（总耗时 5s < 6s，证明由自动交卷主动中止）
    fireEvent.click(screen.getByText("LAN"));
    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(2);
    expect(capturedSignals[0]?.aborted).toBe(false);

    // 推进剩余 3 秒到达 00:00 -> 自动交卷先中止在途 saveDraft，并携带最新内存答案 A 和 base_revision=2 提交
    await act(async () => {
      vi.advanceTimersByTime(3000);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(capturedSignals[0]?.aborted).toBe(true);
    expect(mockItExamApi.submitAttempt).toHaveBeenCalledWith(
      923,
      expect.objectContaining({
        duration_seconds: 2700,
        answers: { "1": "A" },
        base_revision: 2,
        client_seq: expect.any(Number),
        client_session_id: expect.any(String),
      }),
    );
  });

  it("NEW-1 (office upload) & NEW-3 (410 gone): uploadGradeOffice passes base_revision, triggers resync on revision jump, and HTTP 410 clears gone attempt", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    const OFFICE_Q = {
      id: 40,
      section_type: "operation" as const,
      question_type: "op_excel" as const,
      title: "Excel 平均分",
      knowledge_tag: "表格数据处理",
      difficulty: 2,
      score: 10,
      stem_md: "计算平均分",
      options_json: null,
      source_refs: [],
      appear_count: 1,
      asset_filename: "score.xlsx",
      has_asset: true,
      blank_labels: [],
    };

    saveTabSession("101", "operation", {
      session: {
        attempt_id: 927,
        mode: "operation",
        title: "操作实训",
        total_score: 12,
        duration_minutes: 0,
        elapsed_seconds: 10,
        draft_revision: 0,
        questions: [OFFICE_Q, SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 10,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
    });

    // 另一 tab (mock) 处于服务端已彻底删除 (HTTP 410)
    saveTabSession("101", "mock", {
      session: {
        attempt_id: 928,
        mode: "mock_paper",
        title: "已删除模考",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 10,
        remaining_seconds: 2690,
        started_at: now.toISOString(),
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: { "1": "A" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 10,
      savedAt: now.getTime(),
      serverElapsedSec: 10,
      serverRemainingSec: 2690,
      timerSyncedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        operation: {
          attempt_id: 927,
          mode: "operation",
          title: "操作实训",
          total_questions: 2,
          answered_count: 0,
          duration_seconds: 10,
          elapsed_seconds: 10,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 0,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [927],
    });

    const resyncAfterUpload = createDeferred<Record<string, unknown>>();
    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 927,
        mode: "operation",
        title: "操作实训",
        total_score: 12,
        duration_minutes: 0,
        elapsed_seconds: 10,
        remaining_seconds: null,
        draft_revision: 0,
        questions: [OFFICE_Q, SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockImplementationOnce(() => resyncAfterUpload.promise);

    mockItExamApi.getAttemptDetail.mockRejectedValue({
      response: { status: 410, data: { detail: "Gone" } },
    });

    mockItExamApi.uploadGradeOffice.mockResolvedValue({
      question_id: 40,
      section_type: "operation",
      question_type: "op_excel",
      earned_score: 10,
      max_score: 10,
      is_correct: true,
      feedback: "满分",
      analysis_md: "",
      draft_revision: 3,
      stale_base_revision: true,
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=operation"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // HTTP 410 -> 过期 mock 本地会话必须被清理
    expect(loadAllTabSessions("101").mock).toBeUndefined();

    // 触发 Office 上传 -> 透传 base_revision=0；因返回 rev=3(stale_base_revision=true)，不提前跳 rev，并触发强制 resync
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();
    const fakeFile = new File(["excel"], "done.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    fireEvent.change(fileInput, { target: { files: [fakeFile] } });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.uploadGradeOffice).toHaveBeenCalledWith(
      40,
      fakeFile,
      927,
      expect.objectContaining({
        base_revision: 0,
        client_seq: expect.any(Number),
        client_session_id: expect.any(String),
      }),
    );
    expect(loadAllTabSessions("101").operation?.serverDraftRevision).toBe(0);
    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledTimes(2);

    resyncAfterUpload.resolve({
      attempt_id: 927,
      mode: "operation",
      title: "操作实训",
      total_score: 12,
      duration_minutes: 0,
      elapsed_seconds: 15,
      remaining_seconds: null,
      draft_revision: 3,
      questions: [OFFICE_Q, SAMPLE_QUESTION],
      draft_answers: { "40": { uploaded_filename: "done.xlsx", graded: true }, "1": "A" },
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(loadAllTabSessions("101").operation?.serverDraftRevision).toBe(3);
    expect(loadAllTabSessions("101").operation?.answers["1"]).toBe("A");
  });

  it("NEW-8: includes cached wrong_retry sessions in overview resync instead of skipping them", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    saveTabSession("101", "choice", {
      session: {
        attempt_id: 924,
        mode: "wrong_retry",
        title: "错题重做：局域网缩写",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 10,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 10,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        wrong_retry: {
          attempt_id: 924,
          mode: "wrong_retry",
          title: "错题重做：局域网缩写",
          total_questions: 1,
          answered_count: 1,
          duration_seconds: 20,
          elapsed_seconds: 20,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 2,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [924],
    });

    mockItExamApi.getActiveAttempt.mockResolvedValue({
      attempt_id: 924,
      mode: "wrong_retry",
      title: "错题重做：局域网缩写",
      total_score: 2,
      duration_minutes: 0,
      elapsed_seconds: 20,
      remaining_seconds: null,
      draft_revision: 2,
      questions: [SAMPLE_QUESTION],
      draft_answers: { "1": "A" },
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=choice"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledWith("wrong_retry", 924);
    const synced = loadAllTabSessions("101").choice;
    expect(synced?.serverDraftRevision).toBe(2);
    expect(synced?.answers).toEqual({ "1": "A" });
  });

  it("NEW-9a & NEW-9b: shows non-blocking info toast on conflict resync and clears ghost answers when 0-answer attempt auto-settles", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    // 9a: 脏草稿保存遇到 stale_revision，resync 拉回不同云端答案 A -> 触发 showMessage.info
    saveTabSession("101", "choice", {
      session: {
        attempt_id: 925,
        mode: "choice",
        title: "选择题专项",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 10,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: { "1": "B" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 10,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: true,
      dirtyAnswerKeys: ["1"],
      lastSyncedAnswers: {},
    });

    // 9b: 另一 Tab (mock) 留有本地幽灵答案 "A"，但服务端已 0 答案超时自动结算
    saveTabSession("101", "mock", {
      session: {
        attempt_id: 926,
        mode: "mock_paper",
        title: "2026 空卷超时模考",
        total_score: 2,
        duration_minutes: 45,
        elapsed_seconds: 2600,
        remaining_seconds: 100,
        started_at: new Date(now.getTime() - 2800_000).toISOString(),
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: { "1": "A" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 2600,
      savedAt: now.getTime(),
      serverElapsedSec: 2600,
      serverRemainingSec: 100,
      timerSyncedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: true,
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        choice: {
          attempt_id: 925,
          mode: "choice",
          title: "选择题专项",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 10,
          elapsed_seconds: 10,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 0,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [925],
    });

    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 925,
        mode: "choice",
        title: "选择题专项",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 10,
        remaining_seconds: null,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockResolvedValueOnce({
        attempt_id: 925,
        mode: "choice",
        title: "选择题专项",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 15,
        remaining_seconds: null,
        draft_revision: 1,
        questions: [SAMPLE_QUESTION],
        draft_answers: { "1": "A" },
        graded_items: {
          "1": {
            question_id: 1,
            section_type: "choice",
            question_type: "single",
            earned_score: 2,
            max_score: 2,
            is_correct: true,
            feedback: "回答正确",
            analysis_md: "",
          },
        },
        flagged_ids: [],
        current_index: 0,
      });

    mockItExamApi.saveDraft.mockResolvedValue({
      saved: false,
      applied: false,
      stale: true,
      reason: "stale_revision",
      attempt_id: 925,
      duration_seconds: 15,
      elapsed_seconds: 15,
      remaining_seconds: null,
      draft_revision: 1,
    });

    // 926 已超时以 0 答案自动结算（student_answer 全部为 null）
    mockItExamApi.getAttemptDetail.mockResolvedValue({
      attempt_id: 926,
      status: "submitted",
      title: "2026 空卷超时模考",
      mode: "mock_paper",
      earned_score: 0,
      total_score: 2,
      duration_seconds: 2700,
      ai_summary: "【已超时自动按截止前云端草稿结算】本次得分 0/2 分。",
      section_breakdown: { choice: { earned: 0, total: 2 } },
      items: [
        {
          order: 1,
          question: SAMPLE_QUESTION,
          student_answer: null,
          grade: {
            question_id: 1,
            section_type: "choice",
            question_type: "single",
            earned_score: 0,
            max_score: 2,
            is_correct: false,
            feedback: "未作答",
            analysis_md: "",
          },
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=choice"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // 验证 NEW-9b：926 结算后本地幽灵答案 "A" 必须清空为 {}
    const settledMock = loadAllTabSessions("101").mock;
    expect(settledMock?.paperResult?.earned_score).toBe(0);
    expect(settledMock?.answers).toEqual({});

    // 触发 6s 自动暂存 -> 返回 stale_revision -> resync 拉回云端 A -> 弹出 showMessage.info
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(loadAllTabSessions("101").choice?.answers).toEqual({ "1": "A" });
    expect(mockShowMessage.info).toHaveBeenCalled();
  });

  it("Round 6 Bug 1: submit sends same client_session_id and strictly higher client_seq than aborted in-flight autosave", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    saveTabSession("101", "choice", {
      session: {
        attempt_id: 930,
        mode: "choice",
        title: "选择题专项",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 10,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 10,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
      lastSyncedAnswers: {},
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        choice: {
          attempt_id: 930,
          mode: "choice",
          title: "选择题专项",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 10,
          elapsed_seconds: 10,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 0,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [930],
    });

    mockItExamApi.getActiveAttempt.mockResolvedValue({
      attempt_id: 930,
      mode: "choice",
      title: "选择题专项",
      total_score: 2,
      duration_minutes: 0,
      elapsed_seconds: 10,
      remaining_seconds: null,
      draft_revision: 0,
      questions: [SAMPLE_QUESTION],
      draft_answers: {},
      graded_items: {},
      flagged_ids: [],
      current_index: 0,
    });

    const inFlightDraft = createDeferred<any>();
    let capturedSignal: AbortSignal | undefined;
    mockItExamApi.saveDraft.mockImplementation((_aid, _payload, opts) => {
      capturedSignal = opts?.signal;
      return inFlightDraft.promise;
    });

    mockItExamApi.submitAttempt.mockResolvedValue({
      attempt_id: 930,
      title: "选择题专项",
      mode: "choice",
      status: "submitted",
      earned_score: 2,
      total_score: 2,
      duration_seconds: 18,
      ai_summary: "满分",
      section_breakdown: { choice: { earned: 2, total: 2 } },
      graded_items: [
        {
          question_id: 1,
          section_type: "choice",
          question_type: "single",
          earned_score: 2,
          max_score: 2,
          is_correct: true,
          student_answer: "A",
          feedback: "正确",
          analysis_md: "",
        },
      ],
      submitted_answers: { "1": "A" },
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=choice"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // 选择错误项 B，触发 6s 自动暂存（挂起未回执）
    fireEvent.click(screen.getByText("WAN"));
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    const draftPayload = mockItExamApi.saveDraft.mock.calls[0][1];
    expect(draftPayload.answers).toEqual({ "1": "B" });
    expect(draftPayload.base_revision).toBe(0);
    expect(typeof draftPayload.client_session_id).toBe("string");
    expect(typeof draftPayload.client_seq).toBe("number");
    expect(capturedSignal?.aborted).toBe(false);

    // 未收到回执前学生改选 A 并立刻点击交卷 -> 确认交卷
    fireEvent.click(screen.getByText("LAN"));
    const submitBtns = screen.getAllByRole("button", { name: /提交本组/ });
    fireEvent.click(submitBtns[0]);
    const confirmBtn = screen.getByRole("button", { name: /确认交卷/ });
    fireEvent.click(confirmBtn);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(capturedSignal?.aborted).toBe(true);
    expect(mockItExamApi.submitAttempt).toHaveBeenCalledTimes(1);
    const [submitAttemptId, submitPayload] = mockItExamApi.submitAttempt.mock.calls[0];
    expect(submitAttemptId).toBe(930);
    expect(submitPayload.answers).toEqual({ "1": "A" });
    expect(submitPayload.base_revision).toBe(0);
    expect(submitPayload.client_session_id).toBe(draftPayload.client_session_id);
    expect(submitPayload.client_seq).toBeGreaterThan(draftPayload.client_seq);
  });

  it("Round 6 Bug 3: earlier active mock attempt recovers from 409 via getActiveAttempt('mock', earlierAttemptId) and retries with updated draft_revision", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);
    const startedAt = new Date(now.getTime() - 300_000).toISOString();

    // 本地会话持有较早的模拟考 931，而概览 active_drafts.mock 返回的是更新的模拟考 932
    saveTabSession("101", "mock", {
      session: {
        attempt_id: 931,
        mode: "mock_paper",
        title: "2026 早期模拟卷",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 300,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 300,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
      lastSyncedAnswers: {},
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_mock_attempt: {
        attempt_id: 932,
        mode: "mock_paper",
        title: "2026 较新模拟卷",
        total_questions: 1,
        answered_count: 0,
        duration_seconds: 60,
        elapsed_seconds: 60,
        duration_minutes: 45,
        remaining_seconds: 2640,
        draft_revision: 0,
        started_at: now.toISOString(),
      },
      active_drafts: {
        mock: {
          attempt_id: 932,
          mode: "mock_paper",
          title: "2026 较新模拟卷",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 60,
          elapsed_seconds: 60,
          duration_minutes: 45,
          remaining_seconds: 2640,
          draft_revision: 0,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [932, 931],
    });

    mockItExamApi.getActiveAttempt
      .mockResolvedValueOnce({
        attempt_id: 931,
        mode: "mock_paper",
        title: "2026 早期模拟卷",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 300,
        remaining_seconds: 2400,
        started_at: startedAt,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      })
      .mockResolvedValueOnce({
        attempt_id: 931,
        mode: "mock_paper",
        title: "2026 早期模拟卷",
        total_score: 100,
        duration_minutes: 45,
        elapsed_seconds: 310,
        remaining_seconds: 2390,
        started_at: startedAt,
        draft_revision: 4,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      });

    mockItExamApi.saveDraft
      .mockRejectedValueOnce({
        response: {
          status: 409,
          data: {
            detail: {
              code: "draft_revision_conflict",
              message: "云端作答进度已有更新",
              current_draft_revision: 4,
            },
          },
        },
      })
      .mockResolvedValueOnce({
        saved: true,
        applied: true,
        stale: false,
        attempt_id: 931,
        duration_seconds: 316,
        elapsed_seconds: 316,
        remaining_seconds: 2384,
        draft_revision: 5,
      });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // 勾选答案触发第一次自动暂存 -> 遇到 409 -> 必须以 ("mock", 931) 精确拉取早期模拟考 rev=4
    fireEvent.click(screen.getByText("LAN"));
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    expect(mockItExamApi.saveDraft.mock.calls[0][1].base_revision).toBe(0);
    expect(mockItExamApi.getActiveAttempt).toHaveBeenLastCalledWith("mock", 931);
    expect(loadAllTabSessions("101").mock?.serverDraftRevision).toBe(4);

    // 下一轮自动暂存必须携带更新后的 base_revision=4 顺利保存
    await act(async () => {
      vi.advanceTimersByTime(6000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(2);
    expect(mockItExamApi.saveDraft.mock.calls[1][0]).toBe(931);
    expect(mockItExamApi.saveDraft.mock.calls[1][1].base_revision).toBe(4);
    expect(loadAllTabSessions("101").mock?.serverDraftRevision).toBe(5);
  });

  it("Round 6 Bug 2: HTTP 409 on checkQuestion and uploadGradeOffice triggers forced resync without clearing exam UI", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const now = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(now);

    const OFFICE_Q = {
      id: 40,
      section_type: "operation" as const,
      question_type: "op_excel" as const,
      title: "Excel 平均分",
      knowledge_tag: "表格数据处理",
      difficulty: 2,
      score: 10,
      stem_md: "使用 AVERAGE 函数计算平均分",
      options_json: null,
      source_refs: [],
      appear_count: 1,
      has_asset: true,
      asset_filename: "score.xlsx",
      blank_labels: [],
    };

    saveTabSession("101", "choice", {
      session: {
        attempt_id: 933,
        mode: "choice",
        title: "选择题冲突测试",
        total_score: 2,
        duration_minutes: 0,
        elapsed_seconds: 10,
        draft_revision: 0,
        questions: [SAMPLE_QUESTION],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: { "1": "B" },
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 10,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: true,
      dirtyAnswerKeys: ["1"],
      lastSyncedAnswers: {},
    });

    saveTabSession("101", "operation", {
      session: {
        attempt_id: 934,
        mode: "operation",
        title: "操作题冲突测试",
        total_score: 10,
        duration_minutes: 0,
        elapsed_seconds: 10,
        draft_revision: 0,
        questions: [OFFICE_Q],
        draft_answers: {},
      },
      currentIndex: 0,
      answers: {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: 10,
      savedAt: now.getTime(),
      serverDraftRevision: 0,
      cloudDirty: false,
      lastSyncedAnswers: {},
    });

    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        choice: {
          attempt_id: 933,
          mode: "choice",
          title: "选择题冲突测试",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 10,
          elapsed_seconds: 10,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 0,
          started_at: now.toISOString(),
        },
        operation: {
          attempt_id: 934,
          mode: "operation",
          title: "操作题冲突测试",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 10,
          elapsed_seconds: 10,
          duration_minutes: 0,
          remaining_seconds: null,
          draft_revision: 0,
          started_at: now.toISOString(),
        },
      },
      active_attempt_ids: [933, 934],
    });

    let choiceCalls = 0;
    let opCalls = 0;
    mockItExamApi.getActiveAttempt.mockImplementation(async (mode, attemptId) => {
      if (mode === "choice" && attemptId === 933) {
        choiceCalls += 1;
        return {
          attempt_id: 933,
          mode: "choice",
          title: "选择题冲突测试",
          total_score: 2,
          duration_minutes: 0,
          elapsed_seconds: 15,
          remaining_seconds: null,
          draft_revision: choiceCalls === 1 ? 0 : 2,
          questions: [SAMPLE_QUESTION],
          draft_answers: choiceCalls === 1 ? {} : { "1": "A" },
          graded_items: {},
          flagged_ids: [],
          current_index: 0,
        };
      }
      opCalls += 1;
      return {
        attempt_id: 934,
        mode: "operation",
        title: "操作题冲突测试",
        total_score: 10,
        duration_minutes: 0,
        elapsed_seconds: 15,
        remaining_seconds: null,
        draft_revision: opCalls === 1 ? 0 : 3,
        questions: [OFFICE_Q],
        draft_answers: opCalls === 1 ? {} : { "40": { uploaded_filename: "good.xlsx", graded: true } },
        graded_items: {},
        flagged_ids: [],
        current_index: 0,
      };
    });

    const conflictErr = {
      response: {
        status: 409,
        data: {
          detail: {
            code: "draft_revision_conflict",
            message: "云端作答进度已有更新，请先同步最新版本后再判分或上传文件",
            current_draft_revision: 2,
          },
        },
      },
    };
    mockItExamApi.checkQuestion.mockRejectedValueOnce(conflictErr);
    mockItExamApi.uploadGradeOffice.mockRejectedValueOnce(conflictErr);

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=choice"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    // 1) 单题验答遇到 409 -> 触发强制 resync，更新 rev=2，且保留做题界面不被清空
    fireEvent.click(screen.getByRole("button", { name: /立即判分|核对答案|验证本题/ }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.checkQuestion).toHaveBeenCalledTimes(1);
    expect(choiceCalls).toBe(2);
    expect(loadAllTabSessions("101").choice?.serverDraftRevision).toBe(2);
    expect(loadAllTabSessions("101").choice?.answers["1"]).toBe("A");
    expect(screen.getByText("局域网英文缩写是？")).toBeInTheDocument();
    expect(mockShowMessage.warning).toHaveBeenCalled();

    // 2) 切换到操作实训 Tab，上传 Office 文件遇到 409 -> 触发强制 resync，更新 rev=3 且保留界面
    fireEvent.click(screen.getByRole("button", { name: /操作实训/ }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeTruthy();
    const fakeFile = new File(["excel"], "stale.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    fireEvent.change(fileInput, { target: { files: [fakeFile] } });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockItExamApi.uploadGradeOffice).toHaveBeenCalledTimes(1);
    expect(mockItExamApi.uploadGradeOffice).toHaveBeenCalledWith(
      40,
      fakeFile,
      934,
      expect.objectContaining({
        base_revision: 0,
        client_seq: expect.any(Number),
        client_session_id: expect.any(String),
      }),
    );
    expect(opCalls).toBe(2);
    expect(loadAllTabSessions("101").operation?.serverDraftRevision).toBe(3);
    expect(loadAllTabSessions("101").operation?.answers["40"]).toEqual({
      uploaded_filename: "good.xlsx",
      graded: true,
    });
    expect(screen.getByText("使用 AVERAGE 函数计算平均分")).toBeInTheDocument();
  });

  function prepareActiveSession(tab: SessionTabKey, session: DrawExamResponse) {
    saveTabSession("101", tab, {
      session,
      currentIndex: 0,
      answers: session.draft_answers || {},
      grades: {},
      flaggedIds: [],
      paperResult: null,
      elapsedSec: session.elapsed_seconds ?? 0,
      savedAt: Date.now(),
      cloudDirty: false,
    });
    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_attempt_ids: [session.attempt_id],
    });
    mockItExamApi.getActiveAttempt.mockResolvedValue(session);
    return () => render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=" + tab]}>
        <ITExamPage />
      </MemoryRouter>,
    );
  }

  it.each([
    { recovery: "reload", latestWriter: "same tab", expectedAnswer: "A" },
    { recovery: "check conflict", latestWriter: "same tab", expectedAnswer: "A" },
    { recovery: "check conflict", latestWriter: "another tab", expectedAnswer: "B" },
    { recovery: "check conflict", latestWriter: "another tab clearing the answer", expectedAnswer: undefined },
  ])("recovers the correct answer after $recovery when the last writer is $latestWriter", async ({
    recovery, latestWriter, expectedAnswer,
  }) => {
    vi.useFakeTimers();
    const session: DrawExamResponse = {
      attempt_id: 935, mode: "choice", title: "续考写入者测试", total_score: 2,
      duration_minutes: 0, draft_revision: 0, questions: [SAMPLE_QUESTION], draft_answers: {},
    };
    const open = prepareActiveSession("choice", session);
    const view = open();
    await act(async () => {});

    const pending = createDeferred<SaveDraftResponse>();
    mockItExamApi.saveDraft.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByText("WAN"));
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    const sent: SaveDraftPayload = mockItExamApi.saveDraft.mock.calls[0][1];
    expect(sent.answers).toEqual({ "1": "B" });

    const matchingWriter = latestWriter === "same tab";
    const cleared = expectedAnswer === undefined;
    const revision = cleared ? 3 : 1;
    mockItExamApi.getActiveAttempt.mockResolvedValue({
      ...session,
      draft_revision: revision,
      draft_answers: cleared ? {} : { "1": "B" },
      question_writers: {
        "1": { session: matchingWriter ? sent.client_session_id : "another-client", seq: sent.client_seq, rev: revision },
      },
    });
    fireEvent.click(screen.getByText("LAN"));
    expect(loadAllTabSessions("101").choice?.answers["1"]).toBe("A");

    if (recovery === "reload") {
      view.unmount();
      open();
      await act(async () => {});
    } else {
      mockItExamApi.checkQuestion.mockRejectedValueOnce({ response: { status: 409 } });
      fireEvent.click(screen.getByRole("button", { name: /立即判分|核对答案|验证本题/ }));
      await act(async () => {});
      expect(mockItExamApi.checkQuestion).toHaveBeenCalledWith(1, "A", 935, expect.objectContaining({
        base_revision: 0,
      }));
    }

    expect(mockItExamApi.getActiveAttempt).toHaveBeenLastCalledWith("choice", 935);
    const recovered = loadAllTabSessions("101").choice;
    expect(recovered?.serverDraftRevision).toBe(revision);
    expect(recovered?.answers["1"]).toBe(expectedAnswer);
    expect(recovered?.dirtyAnswerKeys).toEqual(matchingWriter ? ["1"] : []);

    if (matchingWriter) {
      mockItExamApi.saveDraft.mockResolvedValueOnce({ saved: true, attempt_id: 935, draft_revision: 2 });
      await act(() => vi.advanceTimersByTimeAsync(6000));
      expect(mockItExamApi.saveDraft).toHaveBeenLastCalledWith(935, expect.objectContaining({
        answers: { "1": "A" }, base_revision: 1,
      }), expect.anything());
      expect(loadAllTabSessions("101").choice?.serverDraftRevision).toBe(2);
    }
  });

  it("dispatches a save immediately for an edit made 500 ms before the mock deadline", async () => {
    vi.useFakeTimers();
    const start = new Date("2026-11-22T08:00:00.000Z");
    vi.setSystemTime(start);
    const open = prepareActiveSession("mock", {
      attempt_id: 936, mode: "mock_paper", title: "最后一秒测试", total_score: 2,
      duration_minutes: 45, elapsed_seconds: 2696, remaining_seconds: 4, draft_revision: 1,
      started_at: new Date(start.getTime() - 2696_000).toISOString(),
      questions: [SAMPLE_QUESTION], draft_answers: { "1": "B" },
    });
    const pending = createDeferred<SaveDraftResponse>();
    let savedAt: number | undefined;
    mockItExamApi.saveDraft.mockImplementation(() => {
      savedAt = Date.now();
      return pending.promise;
    });
    open();
    await act(async () => {});
    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(screen.getByText("00:01")).toBeInTheDocument();

    fireEvent.click(screen.getByText("LAN"));
    expect(savedAt).toBe(start.getTime() + 3500);
    expect(mockItExamApi.saveDraft).toHaveBeenCalledWith(936, expect.objectContaining({
      answers: { "1": "A" }, base_revision: 1,
    }), expect.anything());
  });

  it.each(["check", "upload"] as const)("saves marker and index changes after a pending %s finishes", async (interaction) => {
    vi.useFakeTimers();
    const upload = interaction === "upload";
    const question = upload ? {
      ...SAMPLE_QUESTION, id: 40, section_type: "operation" as const, question_type: "op_excel" as const,
      score: 10, options_json: null,
    } : SAMPLE_QUESTION;
    const tab = upload ? "operation" : "choice";
    const open = prepareActiveSession(tab, {
      attempt_id: 937, mode: tab, title: "判分期间的草稿测试", total_score: question.score * 2,
      duration_minutes: 0, draft_revision: 0, questions: [question, { ...question, id: 2 }],
      draft_answers: upload ? {} : { "1": "A" },
    });
    const pending = createDeferred<QuestionGradeResult>();
    const request = upload ? mockItExamApi.uploadGradeOffice : mockItExamApi.checkQuestion;
    request.mockReturnValueOnce(pending.promise);
    mockItExamApi.saveDraft.mockResolvedValue({ saved: true, attempt_id: 937, draft_revision: 2 });
    const view = open();
    await act(async () => {});

    if (upload) {
      const fileInput = view.container.querySelector('input[type="file"]')!;
      fireEvent.change(fileInput, { target: { files: [new File(["excel"], "done.xlsx")] } });
    } else {
      fireEvent.click(screen.getByRole("button", { name: /立即判分|核对答案|验证本题/ }));
    }
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "标记存疑" }));
    fireEvent.keyDown(window, { key: "ArrowRight" });
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(mockItExamApi.saveDraft).not.toHaveBeenCalled();

    await act(async () => pending.resolve({
      question_id: question.id, section_type: question.section_type, question_type: question.question_type,
      earned_score: question.score, max_score: question.score, is_correct: true,
      feedback: "正确", analysis_md: "", draft_revision: 1,
    }));
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(mockItExamApi.saveDraft).toHaveBeenCalledTimes(1);
    expect(mockItExamApi.saveDraft).toHaveBeenCalledWith(937, expect.objectContaining({
      answers: upload ? { "40": { uploaded_filename: "done.xlsx", file_retained: false, graded: true } } : { "1": "A" },
      flagged_ids: [question.id], current_index: 1, base_revision: 1,
    }), expect.anything());
    expect(loadAllTabSessions("101")[tab]?.grades[question.id]?.earned_score).toBe(question.score);
  });
});
