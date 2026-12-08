import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GithubSyncDialog from "./GithubSyncDialog";

const syncApiMock = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  testConnection: vi.fn(),
  trigger: vi.fn(),
  listRuns: vi.fn(),
  getTaskStatus: vi.fn(),
}));

vi.mock("@services", async (importOriginal) => {
  const mod = await importOriginal<Record<string, unknown>>();
  return {
    ...mod,
    githubSyncApi: syncApiMock,
  };
});

const DEFAULT_SETTINGS = {
  repo_url: "https://github.com/owner/2-My-notes",
  repo_owner: "owner",
  repo_name: "2-My-notes",
  branch: "main",
  token_masked: "********9abc",
  token_configured: true,
  enabled: true,
  interval_hours: 48,
  delete_mode: "unpublish" as const,
};

describe("GithubSyncDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    syncApiMock.getSettings.mockResolvedValue({ ...DEFAULT_SETTINGS });
    syncApiMock.listRuns.mockResolvedValue([
      {
        id: 10,
        trigger_type: "manual",
        status: "success",
        repo_owner: "owner",
        repo_name: "2-My-notes",
        branch: "main",
        created_count: 2,
        updated_count: 1,
        deleted_count: 0,
        skipped_count: 3,
        started_at: "2026-12-08T01:00:00Z",
      },
    ]);
    syncApiMock.testConnection.mockResolvedValue({ ok: true, message: "连接成功" });
    syncApiMock.saveSettings.mockImplementation(async (payload) => ({
      ...DEFAULT_SETTINGS,
      repo_url: payload.repo_url,
      branch: payload.branch,
      enabled: payload.enabled,
      interval_hours: payload.interval_hours,
      token_configured: true,
      token_masked: "********new1",
    }));
  });

  it("loads settings & runs and preserves unsaved edits when testing connection", async () => {
    render(<GithubSyncDialog open onOpenChange={vi.fn()} onSyncCompleted={vi.fn()} />);

    const repoInput = (await screen.findByLabelText("仓库地址")) as HTMLInputElement;
    const branchInput = screen.getByLabelText("同步分支") as HTMLInputElement;
    const tokenInput = screen.getByLabelText(/Access Token/) as HTMLInputElement;

    expect(repoInput.value).toBe("https://github.com/owner/2-My-notes");
    expect(screen.getByText("+2 / ~1 / -0 / 略3")).toBeInTheDocument();

    fireEvent.change(repoInput, { target: { value: "https://github.com/other/fork-notes" } });
    fireEvent.change(branchInput, { target: { value: "dev" } });
    fireEvent.change(tokenInput, { target: { value: "ghp_unsaved_token_1234" } });

    expect(screen.getByText(/有未保存修改/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "预览变更" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "立即同步" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "测试连接" }));

    await waitFor(() =>
      expect(syncApiMock.testConnection).toHaveBeenCalledWith({
        repo_url: "https://github.com/other/fork-notes",
        branch: "dev",
        token: "ghp_unsaved_token_1234",
      }),
    );

    expect(repoInput.value).toBe("https://github.com/other/fork-notes");
    expect(branchInput.value).toBe("dev");
    expect(tokenInput.value).toBe("ghp_unsaved_token_1234");
  });

  it("clamps interval hours on save, clears token input, and re-enables sync triggers", async () => {
    render(<GithubSyncDialog open onOpenChange={vi.fn()} onSyncCompleted={vi.fn()} />);

    const branchInput = (await screen.findByLabelText("同步分支")) as HTMLInputElement;
    const tokenInput = screen.getByLabelText(/Access Token/) as HTMLInputElement;
    const intervalInput = screen.getByLabelText("定时间隔（小时）") as HTMLInputElement;

    fireEvent.change(branchInput, { target: { value: "release" } });
    fireEvent.change(tokenInput, { target: { value: "ghp_secret_new1" } });
    fireEvent.change(intervalInput, { target: { value: "9999" } });

    fireEvent.click(screen.getByRole("button", { name: "保存配置" }));

    await waitFor(() =>
      expect(syncApiMock.saveSettings).toHaveBeenCalledWith({
        repo_url: "https://github.com/owner/2-My-notes",
        branch: "release",
        token: "ghp_secret_new1",
        enabled: true,
        interval_hours: 720,
        delete_mode: "unpublish",
      }),
    );

    await waitFor(() => expect(tokenInput.value).toBe(""));
    expect(screen.getByRole("button", { name: "立即同步" })).toBeEnabled();
  });

  it("forwards expected_target on trigger and polls Celery task until completion", async () => {
    const onSyncCompleted = vi.fn();
    syncApiMock.trigger.mockResolvedValueOnce({
      id: 0,
      trigger_type: "manual",
      status: "queued:task-sync-1",
      repo_owner: "owner",
      repo_name: "2-My-notes",
      branch: "main",
      created_count: 0,
      updated_count: 0,
      deleted_count: 0,
      skipped_count: 0,
      started_at: "2026-12-08T02:00:00Z",
      task_id: "task-sync-1",
    });
    syncApiMock.getTaskStatus
      .mockResolvedValueOnce({
        task_id: "task-sync-1",
        state: "PROGRESS",
        ready: false,
        successful: false,
        progress_percent: 45,
        progress_done: 2,
        progress_total: 4,
        progress_phase: "sync",
        progress_current: "chapters/02.typ",
        created_paths: [],
        updated_paths: [],
        deleted_paths: [],
        compiled_note_ids: [],
        compile_failed: [],
      })
      .mockResolvedValueOnce({
        task_id: "task-sync-1",
        state: "SUCCESS",
        ready: true,
        successful: true,
        run_id: 11,
        repo_owner: "owner",
        repo_name: "2-My-notes",
        branch: "main",
        progress_percent: 100,
        progress_done: 4,
        progress_total: 4,
        progress_phase: "done",
        progress_current: "",
        created_paths: ["chapters/02.typ"],
        updated_paths: [],
        deleted_paths: [],
        compiled_note_ids: [101],
        compile_failed: [],
      });

    const origSetTimeout = window.setTimeout.bind(window);
    const timeoutSpy = vi.spyOn(window, "setTimeout").mockImplementation(((
      cb: TimerHandler,
      delay?: number,
      ...args: unknown[]
    ) => {
      if (delay === 1200 && typeof cb === "function") {
        return origSetTimeout(cb, 0, ...args);
      }
      return origSetTimeout(cb, delay, ...args);
    }) as typeof window.setTimeout);

    try {
      render(<GithubSyncDialog open onOpenChange={vi.fn()} onSyncCompleted={onSyncCompleted} />);
      await screen.findByLabelText("仓库地址");

      fireEvent.click(screen.getByRole("button", { name: "立即同步" }));

      await waitFor(() =>
        expect(syncApiMock.trigger).toHaveBeenCalledWith(
          false,
          false,
          false,
          undefined,
          undefined,
          { repo_owner: "owner", repo_name: "2-My-notes", branch: "main" },
          undefined,
        ),
      );

      await waitFor(() => expect(syncApiMock.getTaskStatus).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(onSyncCompleted).toHaveBeenCalledTimes(1));
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it("renders mass-delete manifest card on HTTP 400 and submits exact confirmation token on confirm", async () => {
    const confirmToken = "a".repeat(64);
    syncApiMock.trigger
      .mockRejectedValueOnce({
        response: {
          status: 400,
          data: {
            detail: {
              message: "本次同步将删除 2/2 篇同步笔记，超过半数，已停止",
              pending_delete_paths: ["chapters/01.typ", "chapters/02.typ"],
              confirm_delete_token: confirmToken,
              run_id: 77,
              repo_owner: "owner",
              repo_name: "2-My-notes",
              branch: "main",
            },
          },
        },
      })
      .mockResolvedValueOnce({
        id: 78,
        trigger_type: "manual",
        status: "success",
        repo_owner: "owner",
        repo_name: "2-My-notes",
        branch: "main",
        created_count: 0,
        updated_count: 0,
        deleted_count: 2,
        skipped_count: 0,
        started_at: "2026-12-08T03:00:00Z",
      });

    const onSyncCompleted = vi.fn();
    render(<GithubSyncDialog open onOpenChange={vi.fn()} onSyncCompleted={onSyncCompleted} />);
    await screen.findByLabelText("仓库地址");

    fireEvent.click(screen.getByRole("button", { name: "立即同步" }));

    expect(await screen.findByText("chapters/01.typ")).toBeInTheDocument();
    expect(screen.getByText("chapters/02.typ")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "确认执行删除并重新同步" }));

    await waitFor(() =>
      expect(syncApiMock.trigger).toHaveBeenLastCalledWith(
        false,
        false,
        true,
        ["chapters/01.typ", "chapters/02.typ"],
        confirmToken,
        { repo_owner: "owner", repo_name: "2-My-notes", branch: "main" },
        77,
      ),
    );
    await waitFor(() => expect(onSyncCompleted).toHaveBeenCalledTimes(1));
  });
});
