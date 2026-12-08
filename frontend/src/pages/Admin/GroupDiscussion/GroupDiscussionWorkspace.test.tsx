import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryKeys } from "@hooks/queries/queryKeys";
import { showMessage } from "@/lib/toast";
import { groupDiscussionApi } from "@services/agents";
import type { SessionRow } from "./constants";
import GroupDiscussionWorkspace from "./GroupDiscussionWorkspace";

const mockSessions = vi.fn<() => { items: SessionRow[]; total: number }>();
const mockAnalysesBySession = vi.fn<(sessionId: number | undefined) => unknown[]>();

vi.mock("@hooks/useAdminSSE", () => ({
  useAdminSSE: vi.fn(),
}));

vi.mock("@hooks/queries/useAgentDataQuery", () => ({
  useGroupDiscussionSessions: () => ({
    data: mockSessions(),
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useDiscussionPublicConfig: () => ({
    data: { enabled: true, join_lock_seconds: 300, rate_limit_seconds: 2 },
  }),
  useAllAgents: () => ({
    data: {
      items: [
        { id: 9, agent_name: "教学分析助手", name: "教学分析助手", agent_type: "general" },
      ],
    },
  }),
  useGroupDiscussionMessages: () => ({
    data: [],
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGroupDiscussionMembers: () => ({
    data: { items: [] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGroupDiscussionAnalyses: (sessionId: number | undefined) => ({
    data: mockAnalysesBySession(sessionId),
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

vi.mock("@services/agents", () => ({
  groupDiscussionApi: {
    adminAnalyze: vi.fn(),
    adminCompareAnalyze: vi.fn(),
    adminCrossSystemAnalyze: vi.fn(),
    adminDeleteSession: vi.fn(),
    adminBatchDeleteSessions: vi.fn(),
    adminAddMember: vi.fn(),
    adminRemoveMember: vi.fn(),
    adminMuteUser: vi.fn(),
    adminUnmuteUser: vi.fn(),
    adminStudentProfile: vi.fn(),
    adminExportSessions: vi.fn(),
    setPublicConfig: vi.fn(),
  },
}));

vi.mock("@services/users", () => ({
  userApi: { getUsers: vi.fn() },
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    error: vi.fn(),
    warning: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    loading: vi.fn(),
    destroy: vi.fn(),
  },
}));

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const sessionRow = (overrides: Partial<SessionRow> & { id: number }): SessionRow => ({
  session_date: "2026-12-08",
  class_name: "高一1班",
  group_no: "1",
  message_count: 3,
  created_at: "2026-12-08T01:00:00Z",
  last_message_at: "2026-12-08T01:10:00Z",
  ...overrides,
});

function renderWorkspace() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
  const view = render(
    <QueryClientProvider client={queryClient}>
      <GroupDiscussionWorkspace />
    </QueryClientProvider>,
  );
  return { queryClient, invalidateSpy, ...view };
}

describe("GroupDiscussionWorkspace P0 fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSessions.mockReturnValue({
      items: [
        sessionRow({ id: 1, group_no: "1" }),
        sessionRow({ id: 2, group_no: "2" }),
      ],
      total: 2,
    });
    mockAnalysesBySession.mockImplementation((sessionId) => {
      if (sessionId === 2) {
        return [
          {
            id: 201,
            session_id: 2,
            agent_id: 9,
            analysis_type: "learning_topics",
            prompt: "",
            result_text: "会话2既有历史分析",
            created_at: "2026-12-08T02:00:00Z",
          },
        ];
      }
      return [];
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("ignores stale in-flight session analysis results after switching sessions", async () => {
    const user = userEvent.setup();
    const pending = deferred<Awaited<ReturnType<typeof groupDiscussionApi.adminAnalyze>>>();
    vi.mocked(groupDiscussionApi.adminAnalyze).mockReturnValueOnce(pending.promise);

    const { invalidateSpy } = renderWorkspace();

    await user.click(screen.getByRole("combobox", { name: "分析智能体" }));
    await user.click(await screen.findByRole("option", { name: "教学分析助手" }));

    await user.click(screen.getByRole("tab", { name: /智能分析/ }));
    const analyzeBtn = screen.getByRole("button", { name: "开始分析" });
    await user.click(analyzeBtn);

    expect(groupDiscussionApi.adminAnalyze).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: 1, agentId: 9 }),
    );
    expect(screen.getByText(/正在调用智能体生成分析结果/)).toBeInTheDocument();

    // Switch to session 2 while session 1's analysis is still in-flight
    await user.click(screen.getByRole("button", { name: /^高一1班.*2组/ }));

    expect(screen.queryByText(/正在调用智能体生成分析结果/)).not.toBeInTheDocument();
    expect(await screen.findAllByText("会话2既有历史分析")).not.toHaveLength(0);
    expect(screen.getByRole("button", { name: "开始分析" })).toBeEnabled();

    await act(async () => {
      pending.resolve({
        success: true,
        message: "分析成功",
        data: {
          analysis_id: 101,
          result_text: "会话1迟到的分析结果",
          created_at: "2026-12-08T03:00:00Z",
        },
      });
      await pending.promise;
    });

    expect(screen.queryByText("会话1迟到的分析结果")).not.toBeInTheDocument();
    expect(screen.getAllByText("会话2既有历史分析").length).toBeGreaterThan(0);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: queryKeys.discussion.analyses(1),
    });
    expect(showMessage.success).not.toHaveBeenCalledWith("分析完成");
  });

  it("forwards date, className, and prompt to cross-system analysis when selection shares date and class", async () => {
    const user = userEvent.setup();
    vi.mocked(groupDiscussionApi.adminCrossSystemAnalyze).mockResolvedValueOnce({
      success: true,
      message: "跨系统分析完成",
      data: {
        analysis_id: 301,
        result_text: "跨系统结果",
        created_at: "2026-12-08T03:00:00Z",
      },
    });

    renderWorkspace();

    await user.click(screen.getByRole("combobox", { name: "分析智能体" }));
    await user.click(await screen.findByRole("option", { name: "教学分析助手" }));

    await user.click(screen.getByRole("checkbox", { name: "选择会话 高一1班 1组" }));
    await user.click(screen.getByRole("checkbox", { name: "选择会话 高一1班 2组" }));

    await user.click(screen.getByRole("button", { name: /跨系统/ }));
    const promptInput = await screen.findByLabelText(/自定义 Prompt/);
    await user.type(promptInput, "  关注循环结构盲点  ");

    const dialogStartButtons = screen.getAllByRole("button", { name: "开始分析" });
    await user.click(dialogStartButtons[dialogStartButtons.length - 1]);

    await waitFor(() =>
      expect(groupDiscussionApi.adminCrossSystemAnalyze).toHaveBeenCalledWith({
        sessionIds: [1, 2],
        agentId: 9,
        date: "2026-12-08",
        className: "高一1班",
        prompt: "关注循环结构盲点",
      }),
    );
  });

  it("omits ambiguous date and className while still forwarding prompt for mixed sessions", async () => {
    const user = userEvent.setup();
    mockSessions.mockReturnValue({
      items: [
        sessionRow({ id: 1, session_date: "2026-12-08", class_name: "高一1班", group_no: "1" }),
        sessionRow({ id: 3, session_date: "2026-12-07", class_name: "高一2班", group_no: "3" }),
      ],
      total: 2,
    });
    vi.mocked(groupDiscussionApi.adminCrossSystemAnalyze).mockResolvedValueOnce({
      success: true,
      message: "跨系统分析完成",
      data: {
        analysis_id: 302,
        result_text: "混合跨系统结果",
        created_at: "2026-12-08T03:00:00Z",
      },
    });

    renderWorkspace();

    await user.click(screen.getByRole("combobox", { name: "分析智能体" }));
    await user.click(await screen.findByRole("option", { name: "教学分析助手" }));

    await user.click(screen.getByRole("checkbox", { name: "选择会话 高一1班 1组" }));
    await user.click(screen.getByRole("checkbox", { name: "选择会话 高一2班 3组" }));

    await user.click(screen.getByRole("button", { name: /跨系统/ }));
    const promptInput = await screen.findByLabelText(/自定义 Prompt/);
    await user.type(promptInput, "跨班对比");

    const dialogStartButtons = screen.getAllByRole("button", { name: "开始分析" });
    await user.click(dialogStartButtons[dialogStartButtons.length - 1]);

    await waitFor(() =>
      expect(groupDiscussionApi.adminCrossSystemAnalyze).toHaveBeenCalledWith({
        sessionIds: [1, 3],
        agentId: 9,
        date: undefined,
        className: undefined,
        prompt: "跨班对比",
      }),
    );
  });
});
