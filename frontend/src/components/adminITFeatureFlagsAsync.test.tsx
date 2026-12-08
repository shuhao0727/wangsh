import React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { featureFlagsApi, type FeatureFlag } from "@/services/system/featureFlags";
import AdminITTechnology from "@/pages/Admin/ITTechnology";

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const session = vi.hoisted(() => ({ role: "admin" }));

vi.mock("@hooks/useAuth", () => ({
  default: () => ({
    user: { role_code: session.role },
  }),
}));

vi.mock("@/services/system/featureFlags", () => ({
  featureFlagsApi: {
    list: vi.fn(),
    getPublic: vi.fn(),
    save: vi.fn(),
  },
}));

vi.mock("@/components/Admin", () => ({
  AdminPage: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/pages/Admin/ITTechnology/DianmingManager", () => ({ default: () => <div>合成点名管理</div> }));
vi.mock("@/pages/Admin/ITTechnology/components/AgentConfigModal", () => ({
  default: ({ visible }: { visible: boolean }) => (visible ? <div>合成智能体配置弹窗</div> : null),
}));
vi.mock("@/pages/Admin/ITTechnology/learning/MindMapManager", () => ({ default: () => <div>合成导图管理</div> }));

describe("Admin IT feature flags", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.role = "admin";
    vi.mocked(featureFlagsApi.getPublic).mockImplementation(async (key) => {
      if (key === "it_dianming_enabled") {
        return { key, value: { enabled: true } };
      }
      throw new Error(`failed: ${key}`);
    });
  });

  it("keeps successful public flag results when other flag requests fail", async () => {
    render(
      <MemoryRouter>
        <AdminITTechnology />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已启用")).toBeInTheDocument();
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/功能开关加载失败/);
    expect(within(screen.getByRole("listitem", { name: "思维导图" })).getByText("未获取")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(featureFlagsApi.list).not.toHaveBeenCalled();
  });

  it("disables unknown flags when the administrator request fails", async () => {
    session.role = "super_admin";
    vi.mocked(featureFlagsApi.list).mockRejectedValue(new Error("unavailable"));
    render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    await screen.findByRole("alert");
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(10);
    switches.forEach((control) => expect(control).toBeDisabled());
    expect(featureFlagsApi.save).not.toHaveBeenCalled();
  });

  it("enables all switches even when database has not stored rows for every flag yet", async () => {
    session.role = "super_admin";
    vi.mocked(featureFlagsApi.list).mockResolvedValue([
      { key: "it_dianming_enabled", value: { enabled: true } },
    ]);
    vi.mocked(featureFlagsApi.save).mockResolvedValue({
      key: "it_dianming_enabled", value: { enabled: false },
    });
    const user = userEvent.setup();
    render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    const control = screen.getByRole("switch", { name: "随机点名前台入口" });
    await waitFor(() => expect(control).toBeEnabled());
    expect(control).toHaveAttribute("aria-checked", "true");
    await user.click(control);
    await waitFor(() => expect(control).toHaveAttribute("aria-checked", "false"));
    expect(featureFlagsApi.save).toHaveBeenCalledWith({
      key: "it_dianming_enabled", value: { enabled: false },
    });
    expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已禁用")).toBeInTheDocument();
    const unstoredSwitch = screen.getByRole("switch", { name: "思维导图前台入口" });
    expect(unstoredSwitch).toBeEnabled();
    expect(unstoredSwitch).toHaveAttribute("aria-checked", "false");
  });

  it("supports collapsing and expanding individual groups and all groups", async () => {
    session.role = "super_admin";
    vi.mocked(featureFlagsApi.list).mockResolvedValue([]);
    const user = userEvent.setup();
    render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    expect(screen.getByRole("listitem", { name: "Python 实验室" })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "深度学习与大模型" })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "AI 智能体" })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "公开课目录与分类管理" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /AI课程/ }));
    expect(screen.queryByRole("listitem", { name: "深度学习与大模型" })).not.toBeInTheDocument();
    expect(screen.queryByRole("listitem", { name: "AI 智能体" })).not.toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "Python 实验室" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "全部折叠" }));
    expect(screen.queryByRole("listitem", { name: "Python 实验室" })).not.toBeInTheDocument();
    expect(screen.queryByRole("listitem", { name: "公开课目录与分类管理" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "全部展开" }));
    expect(screen.getByRole("listitem", { name: "Python 实验室" })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "深度学习与大模型" })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "公开课目录与分类管理" })).toBeInTheDocument();
  });

  it("disables switches and bulk enable while super_admin refresh is in flight", async () => {
    session.role = "super_admin";
    const refreshDeferred = createDeferred<FeatureFlag[]>();
    vi.mocked(featureFlagsApi.list)
      .mockResolvedValueOnce([{ key: "it_dianming_enabled", value: { enabled: false } }])
      .mockReturnValueOnce(refreshDeferred.promise);

    const user = userEvent.setup();
    render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    const dianmingSwitch = screen.getByRole("switch", { name: "随机点名前台入口" });
    await waitFor(() => expect(dianmingSwitch).toBeEnabled());

    const refreshButton = screen.getByRole("button", { name: "刷新应用状态" });
    const enableAllButton = screen.getByRole("button", { name: "一键全开" });
    await user.click(refreshButton);

    await waitFor(() => expect(refreshButton).toBeDisabled());
    expect(enableAllButton).toBeDisabled();
    screen.getAllByRole("switch").forEach((control) => expect(control).toBeDisabled());
    expect(featureFlagsApi.save).not.toHaveBeenCalled();

    await act(async () => {
      refreshDeferred.resolve([{ key: "it_dianming_enabled", value: { enabled: true } }]);
      await refreshDeferred.promise;
    });

    await waitFor(() => expect(dianmingSwitch).toBeEnabled());
    expect(dianmingSwitch).toHaveAttribute("aria-checked", "true");
    expect(refreshButton).toBeEnabled();
    expect(enableAllButton).toBeEnabled();
  });

  it("ignores a late initial list response after super_admin saves a toggle under StrictMode", async () => {
    session.role = "super_admin";
    const slowFirstList = createDeferred<FeatureFlag[]>();
    vi.mocked(featureFlagsApi.list)
      .mockReturnValueOnce(slowFirstList.promise)
      .mockResolvedValueOnce([{ key: "it_dianming_enabled", value: { enabled: false } }]);
    vi.mocked(featureFlagsApi.save).mockResolvedValue({
      key: "it_dianming_enabled",
      value: { enabled: true },
    });

    const user = userEvent.setup();
    render(
      <React.StrictMode>
        <MemoryRouter>
          <AdminITTechnology />
        </MemoryRouter>
      </React.StrictMode>,
    );

    const dianmingSwitch = screen.getByRole("switch", { name: "随机点名前台入口" });
    await waitFor(() => expect(dianmingSwitch).toBeEnabled());
    expect(dianmingSwitch).toHaveAttribute("aria-checked", "false");

    await user.click(dianmingSwitch);
    await waitFor(() => expect(dianmingSwitch).toHaveAttribute("aria-checked", "true"));
    expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已启用")).toBeInTheDocument();

    await act(async () => {
      slowFirstList.resolve([{ key: "it_dianming_enabled", value: { enabled: false } }]);
      await slowFirstList.promise;
    });

    expect(dianmingSwitch).toHaveAttribute("aria-checked", "true");
    expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已启用")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores a late initial list rejection under StrictMode without clearing loaded flags", async () => {
    session.role = "super_admin";
    const failingFirstList = createDeferred<FeatureFlag[]>();
    vi.mocked(featureFlagsApi.list)
      .mockReturnValueOnce(failingFirstList.promise)
      .mockResolvedValueOnce([{ key: "it_dianming_enabled", value: { enabled: true } }]);

    render(
      <React.StrictMode>
        <MemoryRouter>
          <AdminITTechnology />
        </MemoryRouter>
      </React.StrictMode>,
    );

    const dianmingSwitch = screen.getByRole("switch", { name: "随机点名前台入口" });
    await waitFor(() => expect(dianmingSwitch).toBeEnabled());
    expect(dianmingSwitch).toHaveAttribute("aria-checked", "true");

    await act(async () => {
      failingFirstList.reject(new Error("stale timeout"));
      await failingFirstList.promise.catch(() => undefined);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(dianmingSwitch).toBeEnabled();
    expect(dianmingSwitch).toHaveAttribute("aria-checked", "true");
    expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已启用")).toBeInTheDocument();
  });

  it("disables refresh and bulk enable while a single switch save is in flight", async () => {
    session.role = "super_admin";
    const saveDeferred = createDeferred<FeatureFlag>();
    vi.mocked(featureFlagsApi.list).mockResolvedValue([
      { key: "it_dianming_enabled", value: { enabled: false } },
    ]);
    vi.mocked(featureFlagsApi.save).mockReturnValueOnce(saveDeferred.promise);

    const user = userEvent.setup();
    render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    const dianmingSwitch = screen.getByRole("switch", { name: "随机点名前台入口" });
    await waitFor(() => expect(dianmingSwitch).toBeEnabled());

    const refreshButton = screen.getByRole("button", { name: "刷新应用状态" });
    const enableAllButton = screen.getByRole("button", { name: "一键全开" });
    await user.click(dianmingSwitch);

    await waitFor(() => expect(dianmingSwitch).toBeDisabled());
    expect(refreshButton).toBeDisabled();
    expect(enableAllButton).toBeDisabled();

    await act(async () => {
      saveDeferred.resolve({ key: "it_dianming_enabled", value: { enabled: true } });
      await saveDeferred.promise;
    });

    await waitFor(() => expect(dianmingSwitch).toBeEnabled());
    expect(dianmingSwitch).toHaveAttribute("aria-checked", "true");
    expect(refreshButton).toBeEnabled();
    expect(enableAllButton).toBeEnabled();
  });

  it("disables switches and refresh during bulk enable, and waits for all saves before reloading on partial failure", async () => {
    session.role = "super_admin";
    const firstSave = createDeferred<FeatureFlag>();
    const secondSave = createDeferred<FeatureFlag>();
    const reloadDeferred = createDeferred<FeatureFlag[]>();
    vi.mocked(featureFlagsApi.list)
      .mockResolvedValueOnce([
        { key: "it_python_lab_enabled", value: { enabled: true } },
        { key: "it_game_repo_enabled", value: { enabled: true } },
        { key: "it_machine_learning_enabled", value: { enabled: true } },
        { key: "it_ai_exploration_enabled", value: { enabled: true } },
        { key: "it_agent_exploration_enabled", value: { enabled: true } },
        { key: "it_game_lock_cracker_enabled", value: { enabled: true } },
        { key: "it_exam_enabled", value: { enabled: true } },
        { key: "it_quiet_tree_enabled", value: { enabled: true } },
        { key: "it_dianming_enabled", value: { enabled: false } },
        { key: "it_mindmap_enabled", value: { enabled: false } },
      ])
      .mockReturnValueOnce(reloadDeferred.promise);
    vi.mocked(featureFlagsApi.save).mockImplementation((data) => {
      if (data.key === "it_dianming_enabled") return firstSave.promise;
      if (data.key === "it_mindmap_enabled") return secondSave.promise;
      return Promise.resolve(data);
    });

    const user = userEvent.setup();
    render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    const enableAllButton = await screen.findByRole("button", { name: "一键全开" });
    const refreshButton = screen.getByRole("button", { name: "刷新应用状态" });
    await user.click(enableAllButton);

    await waitFor(() => expect(refreshButton).toBeDisabled());
    expect(enableAllButton).toBeDisabled();
    screen.getAllByRole("switch").forEach((control) => expect(control).toBeDisabled());

    await act(async () => {
      firstSave.reject(new Error("save failed"));
      await Promise.resolve();
    });
    expect(featureFlagsApi.list).toHaveBeenCalledTimes(1);

    await act(async () => {
      secondSave.resolve({ key: "it_mindmap_enabled", value: { enabled: true } });
      await secondSave.promise;
    });

    await waitFor(() => expect(featureFlagsApi.list).toHaveBeenCalledTimes(2));

    await act(async () => {
      reloadDeferred.resolve([
        { key: "it_python_lab_enabled", value: { enabled: true } },
        { key: "it_game_repo_enabled", value: { enabled: true } },
        { key: "it_machine_learning_enabled", value: { enabled: true } },
        { key: "it_ai_exploration_enabled", value: { enabled: true } },
        { key: "it_agent_exploration_enabled", value: { enabled: true } },
        { key: "it_game_lock_cracker_enabled", value: { enabled: true } },
        { key: "it_exam_enabled", value: { enabled: true } },
        { key: "it_quiet_tree_enabled", value: { enabled: true } },
        { key: "it_dianming_enabled", value: { enabled: false } },
        { key: "it_mindmap_enabled", value: { enabled: true } },
      ]);
      await reloadDeferred.promise;
    });

    await waitFor(() => expect(refreshButton).toBeEnabled());
    expect(screen.getByRole("switch", { name: "随机点名前台入口" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("switch", { name: "思维导图前台入口" })).toHaveAttribute("aria-checked", "true");
  });

  it("clears stale states to unknown when super_admin refresh fails and recovers on next refresh", async () => {
    session.role = "super_admin";
    vi.mocked(featureFlagsApi.list)
      .mockResolvedValueOnce([{ key: "it_dianming_enabled", value: { enabled: true } }])
      .mockRejectedValueOnce(new Error("server unavailable"))
      .mockResolvedValueOnce([{ key: "it_dianming_enabled", value: { enabled: false } }]);

    const user = userEvent.setup();
    render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    const dianmingSwitch = screen.getByRole("switch", { name: "随机点名前台入口" });
    await waitFor(() => expect(dianmingSwitch).toBeEnabled());
    expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已启用")).toBeInTheDocument();

    const refreshButton = screen.getByRole("button", { name: "刷新应用状态" });
    await user.click(refreshButton);

    await screen.findByRole("alert");
    expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("未获取")).toBeInTheDocument();
    screen.getAllByRole("switch").forEach((control) => expect(control).toBeDisabled());
    expect(refreshButton).toBeEnabled();

    await user.click(refreshButton);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已禁用")).toBeInTheDocument();
    expect(dianmingSwitch).toBeEnabled();
  });

  it("marks failed read-only flags as unknown instead of keeping stale enabled state on partial refresh failure", async () => {
    session.role = "admin";
    let round = 1;
    vi.mocked(featureFlagsApi.getPublic).mockImplementation(async (key) => {
      if (round === 1) {
        return {
          key,
          value: { enabled: key === "it_dianming_enabled" || key === "it_mindmap_enabled" },
        };
      }
      if (round === 2) {
        if (key === "it_mindmap_enabled") {
          throw new Error("partial failure");
        }
        return { key, value: { enabled: false } };
      }
      return { key, value: { enabled: key === "it_mindmap_enabled" } };
    });

    const user = userEvent.setup();
    render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    await waitFor(() => {
      expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已启用")).toBeInTheDocument();
      expect(within(screen.getByRole("listitem", { name: "思维导图" })).getByText("已启用")).toBeInTheDocument();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    round = 2;
    const refreshButton = screen.getByRole("button", { name: "刷新应用状态" });
    await user.click(refreshButton);

    await waitFor(() => {
      expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已禁用")).toBeInTheDocument();
      expect(within(screen.getByRole("listitem", { name: "思维导图" })).getByText("未获取")).toBeInTheDocument();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("部分功能开关加载失败，未加载的应用状态暂不可用。");
    expect(screen.getByText("0/10（1 项未获取）")).toBeInTheDocument();

    round = 3;
    await user.click(refreshButton);
    await waitFor(() => {
      expect(within(screen.getByRole("listitem", { name: "思维导图" })).getByText("已启用")).toBeInTheDocument();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("1/10")).toBeInTheDocument();
  });

  it("marks all read-only flags as unknown on full refresh failure and recovers on retry", async () => {
    session.role = "admin";
    let round = 1;
    vi.mocked(featureFlagsApi.getPublic).mockImplementation(async (key) => {
      if (round === 1) {
        return { key, value: { enabled: key === "it_dianming_enabled" } };
      }
      if (round === 2) {
        throw new Error("batch 503");
      }
      return { key, value: { enabled: key === "it_dianming_enabled" } };
    });

    const user = userEvent.setup();
    render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    await waitFor(() => {
      expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已启用")).toBeInTheDocument();
    });

    round = 2;
    const refreshButton = screen.getByRole("button", { name: "刷新应用状态" });
    await user.click(refreshButton);

    await waitFor(() => {
      expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("未获取")).toBeInTheDocument();
    });
    expect(screen.getByRole("alert")).toHaveTextContent("功能开关加载失败，请刷新页面后重试。");

    round = 3;
    await user.click(refreshButton);
    await waitFor(() => {
      expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已启用")).toBeInTheDocument();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("hides PythonLab agent config action for regular admin and allows super_admin to open it", async () => {
    session.role = "admin";
    const view = render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    await waitFor(() => {
      expect(within(screen.getByRole("listitem", { name: "随机点名" })).getByText("已启用")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Python 实验室智能体配置" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "随机点名名单管理" })).toBeInTheDocument();
    view.unmount();

    session.role = "super_admin";
    vi.mocked(featureFlagsApi.list).mockResolvedValue([
      { key: "it_python_lab_enabled", value: { enabled: true } },
    ]);
    const user = userEvent.setup();
    render(<MemoryRouter><AdminITTechnology /></MemoryRouter>);

    const agentConfigBtn = await screen.findByRole("button", { name: "Python 实验室智能体配置" });
    await user.click(agentConfigBtn);
    expect(screen.getByText("合成智能体配置弹窗")).toBeInTheDocument();
  });
});
