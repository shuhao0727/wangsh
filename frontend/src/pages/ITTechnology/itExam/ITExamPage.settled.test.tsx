import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ITExamPage from "../ITExamPage";
import { loadAllTabSessions, saveTabSession } from "./sessionStore";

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

const mockAuthState = vi.hoisted(() => ({
  user: { id: 101, username: "stu101", role_code: "student" } as { id: number; username: string; role_code: string } | null,
  isLoading: false,
  isLoggedIn: (() => true) as () => boolean,
}));

vi.mock("@hooks/useAuth", () => ({
  default: () => mockAuthState,
}));

vi.mock("@/lib/toast", () => ({
  showMessage: mockShowMessage,
}));

vi.mock("@/services/it/exam", () => ({
  itExamApi: mockItExamApi,
}));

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
};

const CACHED_MOCK_SESSION = {
  session: {
    attempt_id: 777,
    mode: "mock_paper",
    title: "2026 模拟套卷 501",
    total_score: 100,
    duration_minutes: 45,
    elapsed_seconds: 1200,
    questions: [
      {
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
      },
    ],
  },
  currentIndex: 0,
  answers: { "1": "A" },
  grades: {},
  flaggedIds: [],
  paperResult: null,
  elapsedSec: 1200,
  savedAt: Date.now() - 60_000,
};

const SETTLED_DETAIL = {
  attempt_id: 777,
  title: "2026 模拟套卷 501",
  mode: "mock_paper",
  earned_score: 76,
  total_score: 100,
  duration_seconds: 2700,
  ai_summary: "【已超时自动按截止前云端草稿结算】本次得分 76/100 分。",
  section_breakdown: { choice: { earned: 40, total: 50 } },
  items: [
    {
      order: 1,
      question: CACHED_MOCK_SESSION.session.questions[0],
      student_answer: "A",
      grade: {
        question_id: 1,
        section_type: "choice",
        question_type: "single",
        earned_score: 2,
        max_score: 2,
        is_correct: true,
        feedback: "正确",
        analysis_md: "",
      },
    },
  ],
};

describe("ITExamPage server-settled mock reconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockAuthState.user = { id: 101, username: "stu101", role_code: "student" };
    mockAuthState.isLoading = false;
    mockAuthState.isLoggedIn = () => Boolean(mockAuthState.user);
    mockItExamApi.getMyRecords.mockResolvedValue({ attempts: [], module_mastery: [], wrong_book: [] });
  });

  it("reconciles cached local mock exam into settled state when server overview shows it already settled", async () => {
    saveTabSession("101", "mock", CACHED_MOCK_SESSION);
    mockItExamApi.getOverview.mockResolvedValue(BASE_OVERVIEW);
    mockItExamApi.getAttemptDetail.mockResolvedValue(SETTLED_DETAIL);

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockItExamApi.getAttemptDetail).toHaveBeenCalledWith(777);
    });
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /交卷评分/ })).not.toBeInTheDocument();
    });
    expect(mockShowMessage.warning).toHaveBeenCalled();
  });

  it("reconciles cached local mock exam when submitAttempt fails with already-submitted 400", async () => {
    saveTabSession("101", "mock", CACHED_MOCK_SESSION);
    // 初始概览仍显示进行中，随后服务端并发结算导致点交卷返回 400
    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_mock_attempt: {
        attempt_id: 777,
        mode: "mock_paper",
        title: "2026 模拟套卷 501",
        total_questions: 1,
        answered_count: 1,
        duration_seconds: 1200,
        started_at: new Date().toISOString(),
      },
      active_drafts: {
        mock: {
          attempt_id: 777,
          mode: "mock_paper",
          title: "2026 模拟套卷 501",
          total_questions: 1,
          answered_count: 1,
          duration_seconds: 1200,
          started_at: new Date().toISOString(),
        },
      },
    });
    mockItExamApi.submitAttempt.mockRejectedValue({
      response: { status: 400, data: { detail: "该答卷已提交或已放弃，请勿重复交卷" } },
    });
    mockItExamApi.getAttemptDetail.mockResolvedValue(SETTLED_DETAIL);

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    const submitBtns = await screen.findAllByRole("button", { name: /交卷评分/ });
    expect(submitBtns.length).toBeGreaterThan(0);
    fireEvent.click(submitBtns[0]);
    const confirmBtn = await screen.findByRole("button", { name: /确认交卷/ });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockItExamApi.getAttemptDetail).toHaveBeenCalledWith(777);
    });
    await waitFor(() => {
      expect(screen.queryAllByRole("button", { name: /交卷评分/ })).toHaveLength(0);
    });
  });

  it("clears stale local exam when submitAttempt fails with already-closed 400 and detail is unavailable", async () => {
    saveTabSession("101", "mock", CACHED_MOCK_SESSION);
    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 777,
          mode: "mock_paper",
          title: "2026 模拟套卷 501",
          total_questions: 1,
          answered_count: 1,
          duration_seconds: 1200,
          started_at: new Date().toISOString(),
        },
      },
    });
    mockItExamApi.submitAttempt.mockRejectedValue({
      response: { status: 400, data: { detail: "该答卷已提交或已放弃，请勿重复交卷" } },
    });
    mockItExamApi.getAttemptDetail.mockRejectedValue({
      response: { status: 404, data: { detail: "未找到答卷记录" } },
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    const submitBtns = await screen.findAllByRole("button", { name: /交卷评分/ });
    fireEvent.click(submitBtns[0]);
    const confirmBtn = await screen.findByRole("button", { name: /确认交卷/ });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.queryAllByRole("button", { name: /交卷评分/ })).toHaveLength(0);
    });
  });

  it("keeps older in-progress local draft intact when overview returns a newer active draft and active_attempt_ids includes it", async () => {
    saveTabSession("101", "mock", CACHED_MOCK_SESSION);
    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 888,
          mode: "mock_paper",
          title: "2026 模拟套卷 502",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 10,
          started_at: new Date().toISOString(),
        },
      },
      active_attempt_ids: [888, 777],
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    const submitBtns = await screen.findAllByRole("button", { name: /交卷评分/ });
    expect(submitBtns.length).toBeGreaterThan(0);
    expect(mockItExamApi.getAttemptDetail).not.toHaveBeenCalled();
    expect(mockShowMessage.warning).not.toHaveBeenCalled();
    const persisted = loadAllTabSessions("101").mock;
    expect(persisted?.session?.attempt_id).toBe(777);
    expect(persisted?.answers?.["1"]).toBe("A");
  });

  it("does not wipe older in-progress local draft when overview lacks active_attempt_ids and getAttemptDetail returns in-progress 400", async () => {
    saveTabSession("101", "mock", CACHED_MOCK_SESSION);
    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 888,
          mode: "mock_paper",
          title: "2026 模拟套卷 502",
          total_questions: 1,
          answered_count: 0,
          duration_seconds: 10,
          started_at: new Date().toISOString(),
        },
      },
    });
    mockItExamApi.getAttemptDetail.mockRejectedValue({
      response: { status: 400, data: { detail: "仅支持复盘已交卷的答卷记录" } },
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockItExamApi.getAttemptDetail).toHaveBeenCalledWith(777);
    });
    const submitBtns = await screen.findAllByRole("button", { name: /交卷评分/ });
    expect(submitBtns.length).toBeGreaterThan(0);
    expect(mockShowMessage.warning).not.toHaveBeenCalled();
    const persisted = loadAllTabSessions("101").mock;
    expect(persisted?.session?.attempt_id).toBe(777);
    expect(persisted?.answers?.["1"]).toBe("A");
  });

  it("clears local draft when overview misses it and getAttemptDetail reports abandoned 400", async () => {
    saveTabSession("101", "mock", CACHED_MOCK_SESSION);
    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {},
      active_attempt_ids: [],
    });
    mockItExamApi.getAttemptDetail.mockRejectedValue({
      response: { status: 400, data: { detail: "该答卷已放弃，无法复盘" } },
    });

    render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockItExamApi.getAttemptDetail).toHaveBeenCalledWith(777);
    });
    await waitFor(() => {
      expect(screen.queryAllByRole("button", { name: /交卷评分/ })).toHaveLength(0);
    });
    expect(mockShowMessage.warning).toHaveBeenCalled();
  });

  it("defers overview and my-records while auth is loading and never reconciles active drafts against a guest overview", async () => {
    saveTabSession("101", "mock", CACHED_MOCK_SESSION);
    mockAuthState.user = null;
    mockAuthState.isLoading = true;
    mockAuthState.isLoggedIn = () => false;

    const { rerender } = render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=records"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    expect(mockItExamApi.getOverview).not.toHaveBeenCalled();
    expect(mockItExamApi.getMyRecords).not.toHaveBeenCalled();
    expect(mockItExamApi.getAttemptDetail).not.toHaveBeenCalled();

    // 认证刷新完成，切为已登录用户 101，且服务端返回该用户的活跃草稿 777
    mockAuthState.user = { id: 101, username: "stu101", role_code: "student" };
    mockAuthState.isLoading = false;
    mockAuthState.isLoggedIn = () => true;
    mockItExamApi.getOverview.mockResolvedValue({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 777,
          mode: "mock_paper",
          title: "2026 模拟套卷 501",
          total_questions: 1,
          answered_count: 1,
          duration_seconds: 1200,
          started_at: new Date().toISOString(),
        },
      },
      active_attempt_ids: [777],
    });
    mockItExamApi.getActiveAttempt.mockResolvedValue(CACHED_MOCK_SESSION.session);

    rerender(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=records"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockItExamApi.getOverview).toHaveBeenCalledTimes(1);
      expect(mockItExamApi.getMyRecords).toHaveBeenCalledTimes(1);
    });
    expect(mockItExamApi.getAttemptDetail).not.toHaveBeenCalled();
  });

  it("does not reconcile logged-in local drafts against a stale guest overview when user switches from guest to logged-in", async () => {
    saveTabSession("101", "mock", CACHED_MOCK_SESSION);
    mockAuthState.user = null;
    mockAuthState.isLoading = false;
    mockAuthState.isLoggedIn = () => false;

    // 首次游客加载返回空 active_drafts
    mockItExamApi.getOverview.mockResolvedValueOnce({
      ...BASE_OVERVIEW,
      active_drafts: {},
      active_attempt_ids: [],
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockItExamApi.getOverview).toHaveBeenCalledTimes(1);
    });
    expect(mockItExamApi.getMyRecords).not.toHaveBeenCalled();

    // 随后用户登录为 101，新 overview 尚未返回前不得拿着旧游客 overview 调用 getAttemptDetail(777)
    let resolveLoggedInOverview!: (v: unknown) => void;
    mockItExamApi.getOverview.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLoggedInOverview = resolve;
        }),
    );
    mockAuthState.user = { id: 101, username: "stu101", role_code: "student" };
    mockAuthState.isLoggedIn = () => true;

    rerender(
      <MemoryRouter initialEntries={["/it-technology/exam?tab=mock"]}>
        <ITExamPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(mockItExamApi.getOverview).toHaveBeenCalledTimes(2);
    });
    expect(mockItExamApi.getAttemptDetail).not.toHaveBeenCalled();

    // 新 overview 返回活跃草稿 777 后，依然不触发 getAttemptDetail(777)
    mockItExamApi.getActiveAttempt.mockResolvedValue(CACHED_MOCK_SESSION.session);
    resolveLoggedInOverview({
      ...BASE_OVERVIEW,
      active_drafts: {
        mock: {
          attempt_id: 777,
          mode: "mock_paper",
          title: "2026 模拟套卷 501",
          total_questions: 1,
          answered_count: 1,
          duration_seconds: 1200,
          started_at: new Date().toISOString(),
        },
      },
      active_attempt_ids: [777],
    });

    await waitFor(() => {
      expect(mockItExamApi.getActiveAttempt).toHaveBeenCalledWith("mock", 777);
    });
    expect(mockItExamApi.getAttemptDetail).not.toHaveBeenCalled();
  });
});
