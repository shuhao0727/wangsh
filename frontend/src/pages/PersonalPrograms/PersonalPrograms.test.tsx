import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PersonalProgramsPage from "./index";

const getPublicFlag = vi.hoisted(() =>
  vi.fn<(key: string) => Promise<{ key: string; value: { enabled?: boolean } }>>(),
);
const getXbkPublicConfig = vi.hoisted(() =>
  vi.fn<() => Promise<{ enabled: boolean; public_mode?: "self_lookup" | "full_roster" }>>(),
);

const auth = vi.hoisted(() => ({
  isAuthenticated: false,
  isLoading: false,
  user: undefined as { role_code: string } | undefined,
}));

vi.mock("@hooks/useAuth", () => ({
  default: () => auth,
}));
vi.mock("@/services/system/featureFlags", () => ({
  featureFlagsApi: {
    getPublic: getPublicFlag,
  },
}));
vi.mock("@/services/xbk/publicConfig", () => ({
  xbkPublicConfigApi: {
    get: getXbkPublicConfig,
  },
}));

const DestinationSpy = () => {
  const location = useLocation();
  return <div data-testid="destination">{location.pathname}</div>;
};

function renderPage() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/personal-programs"]}>
        <Routes>
          <Route path="/personal-programs" element={<PersonalProgramsPage />} />
          <Route path="*" element={<DestinationSpy />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  auth.isAuthenticated = false;
  auth.isLoading = false;
  auth.user = undefined;
  vi.clearAllMocks();
  getXbkPublicConfig.mockResolvedValue({
    enabled: true,
    public_mode: "self_lookup",
  });
});

afterEach(() => {
  cleanup();
});

describe("PersonalProgramsPage", () => {
  it("加载态展示紧凑骨架屏，普通用户页头无管理按钮与状态角标", () => {
    getPublicFlag.mockReturnValue(new Promise(() => undefined));
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "个人程序" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "正在加载个人程序" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(screen.queryByRole("button", { name: /程序管理/ })).toBeNull();
    expect(screen.queryByText(/可用程序|状态检测中/)).toBeNull();
  });

  it("开放态展示真实 XBK 入口与自助查课模式标签，支持新标签页打开与直接进入应用", async () => {
    getPublicFlag.mockResolvedValue({
      key: "xbk_public_enabled",
      value: { enabled: true },
    });
    const { container } = renderPage();

    expect(
      await screen.findByRole("heading", { level: 2, name: "校本课（XBK）选课系统" }),
    ).toBeInTheDocument();
    expect(screen.getByText("自助查课")).toBeInTheDocument();
    expect(
      screen.getByText("学生名册维护、课程目录管理、选课统计与工作簿导入导出"),
    ).toBeInTheDocument();
    expect(screen.getByText("学生名册")).toBeInTheDocument();
    expect(screen.getByText("课程目录")).toBeInTheDocument();
    expect(screen.getByText("选课统计与导出")).toBeInTheDocument();
    expect(container.querySelector(".pp-showcase")).toBeNull();
    expect(container.querySelector("img")).toBeNull();

    const newTabLink = screen.getByRole("link", { name: /新标签页打开/ });
    expect(newTabLink).toHaveAttribute("href", "/xbk");
    expect(newTabLink).toHaveAttribute("target", "_blank");
    expect(newTabLink).toHaveAttribute("rel", "noopener noreferrer");

    fireEvent.click(screen.getByRole("button", { name: /进入应用/ }));
    expect(screen.getByTestId("destination")).toHaveTextContent("/xbk");
  });

  it("未开放态对普通用户显示空态与返回首页", async () => {
    getPublicFlag.mockResolvedValue({
      key: "xbk_public_enabled",
      value: { enabled: false },
    });
    renderPage();

    expect(await screen.findByText("暂无已开放的个人程序")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /程序管理/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /返回首页/ }));
    expect(screen.getByTestId("destination")).toHaveTextContent("/home");
  });

  it("未开放态对 teacher 与 admin 展示仅教职工/管理员可见条目且不显示程序管理按钮", async () => {
    for (const roleCode of ["teacher", "admin"] as const) {
      auth.isAuthenticated = true;
      auth.user = { role_code: roleCode };
      getPublicFlag.mockResolvedValue({
        key: "xbk_public_enabled",
        value: { enabled: false },
      });
      const view = renderPage();

      expect(
        await screen.findByRole("heading", { level: 2, name: "校本课（XBK）选课系统" }),
      ).toBeInTheDocument();
      expect(screen.getByText("仅教职工/管理员可见")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /程序管理/ })).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: /进入应用/ }));
      expect(screen.getByTestId("destination")).toHaveTextContent("/xbk");
      view.unmount();
    }
  });

  it("未开放态对 super_admin 展示仅教职工/管理员可见条目及程序管理按钮", async () => {
    auth.isAuthenticated = true;
    auth.user = { role_code: "super_admin" };
    getPublicFlag.mockResolvedValue({
      key: "xbk_public_enabled",
      value: { enabled: false },
    });
    renderPage();

    expect(
      await screen.findByRole("heading", { level: 2, name: "校本课（XBK）选课系统" }),
    ).toBeInTheDocument();
    expect(screen.getByText("仅教职工/管理员可见")).toBeInTheDocument();
    const manageBtn = screen.getByRole("button", { name: "程序管理" });
    fireEvent.click(manageBtn);
    expect(screen.getByTestId("destination")).toHaveTextContent("/admin/personal-programs");
  });

  it("请求失败时展示错误状态，点击重试重新请求并恢复入口", async () => {
    getPublicFlag
      .mockRejectedValueOnce(new Error("network error"))
      .mockResolvedValueOnce({
        key: "xbk_public_enabled",
        value: { enabled: true },
      });
    renderPage();

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("加载失败")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /重试/ }));

    await waitFor(() => {
      expect(getPublicFlag).toHaveBeenCalledTimes(2);
    });
    expect(
      await screen.findByRole("heading", { level: 2, name: "校本课（XBK）选课系统" }),
    ).toBeInTheDocument();
  });
});
