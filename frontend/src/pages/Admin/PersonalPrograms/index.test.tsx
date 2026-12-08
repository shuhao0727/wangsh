import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminPersonalPrograms from "./index";
import { showMessage } from "@/lib/toast";

const getPublicFlag = vi.hoisted(() =>
  vi.fn<(key: string) => Promise<{ key: string; value: { enabled?: boolean } }>>(),
);
const saveFlag = vi.hoisted(() =>
  vi.fn<
    (data: {
      key: string;
      value: { enabled?: boolean; public_mode?: string };
    }) => Promise<{ key: string; value: { enabled?: boolean; public_mode?: string } }>
  >(),
);
const getXbkPublicConfig = vi.hoisted(() =>
  vi.fn<() => Promise<{ enabled: boolean; public_mode?: "self_lookup" | "full_roster" }>>(),
);

vi.mock("@/services/system/featureFlags", () => ({
  featureFlagsApi: {
    getPublic: getPublicFlag,
    save: saveFlag,
  },
}));
vi.mock("@/services/xbk/publicConfig", () => ({
  xbkPublicConfigApi: {
    get: getXbkPublicConfig,
  },
}));
vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function renderPage() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <AdminPersonalPrograms />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getXbkPublicConfig.mockResolvedValue({
    enabled: false,
    public_mode: "self_lookup",
  });
});

afterEach(() => {
  cleanup();
});

describe("AdminPersonalPrograms", () => {
  it("加载态展示骨架屏并在加载后渲染注册表统计与导航隐藏提示", async () => {
    let resolveFlag!: (val: { key: string; value: { enabled?: boolean } }) => void;
    getPublicFlag.mockImplementation((key) => {
      if (key === "personal_programs_nav_enabled") {
        return Promise.resolve({ key, value: { enabled: false } });
      }
      return new Promise((resolve) => {
        resolveFlag = resolve;
      });
    });

    renderPage();
    expect(screen.getByLabelText("正在加载个人程序配置")).toHaveAttribute(
      "aria-busy",
      "true",
    );

    resolveFlag({ key: "xbk_public_enabled", value: { enabled: false } });

    expect(
      await screen.findByRole("heading", { level: 2, name: "校本课 (XBK)" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("仅教职工/管理员")).toBeInTheDocument();
    expect(screen.getByText(/前台顶栏与首页入口当前处于隐藏状态/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "前往系统设置" })).toHaveAttribute(
      "href",
      "/admin/system",
    );
    const openLink = screen.getByRole("link", { name: "打开" });
    expect(openLink).toHaveAttribute("href", "/xbk");
    expect(openLink).toHaveAttribute("target", "_blank");
  });

  it("切换开关与公开模式调用 featureFlagsApi.save 并更新状态与成功提示", async () => {
    let currentEnabled = false;
    let currentMode: "self_lookup" | "full_roster" = "self_lookup";
    getPublicFlag.mockImplementation(async (key) => {
      if (key === "personal_programs_nav_enabled") {
        return { key, value: { enabled: true } };
      }
      return { key, value: { enabled: currentEnabled } };
    });
    getXbkPublicConfig.mockImplementation(async () => ({
      enabled: currentEnabled,
      public_mode: currentMode,
    }));
    saveFlag.mockImplementation(async (payload) => {
      if (typeof payload.value.enabled === "boolean") {
        currentEnabled = payload.value.enabled;
      }
      if (
        payload.value.public_mode === "self_lookup" ||
        payload.value.public_mode === "full_roster"
      ) {
        currentMode = payload.value.public_mode;
      }
      return payload;
    });

    renderPage();

    expect(await screen.findByText("仅教职工/管理员")).toBeInTheDocument();
    const toggle = screen.getByRole("switch", {
      name: "校本课 (XBK)前台开放状态",
    });
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(saveFlag).toHaveBeenCalledWith({
        key: "xbk_public_enabled",
        value: { enabled: true, public_mode: "self_lookup" },
      });
    });
    await waitFor(() => {
      expect(toggle).toBeChecked();
    });
    expect(await screen.findByText("开放·自助查课")).toBeInTheDocument();
    expect(showMessage.success).toHaveBeenCalledWith("已开启前台 校本课 (XBK) 入口");

    const fullRosterBtn = screen.getByRole("radio", { name: "全表公开" });
    fireEvent.click(fullRosterBtn);

    expect(
      await screen.findByText("确认切换为「全表公开」？"),
    ).toBeInTheDocument();
    expect(saveFlag).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(saveFlag).toHaveBeenCalledTimes(1);

    fireEvent.click(fullRosterBtn);
    fireEvent.click(
      await screen.findByRole("button", { name: "确认切换为全表公开" }),
    );

    await waitFor(() => {
      expect(saveFlag).toHaveBeenCalledWith({
        key: "xbk_public_enabled",
        value: { enabled: true, public_mode: "full_roster" },
      });
    });
    expect(await screen.findByText("开放·全表公开")).toBeInTheDocument();
  });

  it("保存失败时回滚开关状态并提示错误", async () => {
    getPublicFlag.mockResolvedValue({
      key: "xbk_public_enabled",
      value: { enabled: false },
    });
    saveFlag.mockRejectedValueOnce(new Error("forbidden"));

    renderPage();

    expect(await screen.findByText("仅教职工/管理员")).toBeInTheDocument();
    const toggle = screen.getByRole("switch", {
      name: "校本课 (XBK)前台开放状态",
    });
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(showMessage.error).toHaveBeenCalledWith(
        "更新失败，请确认已登录超级管理员账号",
      );
    });
    await waitFor(() => {
      expect(toggle).not.toBeChecked();
    });
    expect(screen.getByText("仅教职工/管理员")).toBeInTheDocument();
  });

  it("加载失败时展示告警横幅并禁用开关，点击重试后恢复", async () => {
    getPublicFlag.mockImplementation(async (key) => {
      if (key === "personal_programs_nav_enabled") {
        return { key, value: { enabled: true } };
      }
      throw new Error("network error");
    });

    renderPage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "无法读取部分或全部个人程序开放状态，受影响条目暂不可切换。",
    );
    const toggle = screen.getByRole("switch", {
      name: "校本课 (XBK)前台开放状态",
    });
    expect(toggle).toBeDisabled();
    expect(screen.getByText("状态未知")).toBeInTheDocument();

    getPublicFlag.mockResolvedValue({
      key: "xbk_public_enabled",
      value: { enabled: true },
    });
    fireEvent.click(screen.getByRole("button", { name: /重试/ }));

    await waitFor(() => {
      expect(toggle).not.toBeDisabled();
      expect(toggle).toBeChecked();
    });
  });
});
