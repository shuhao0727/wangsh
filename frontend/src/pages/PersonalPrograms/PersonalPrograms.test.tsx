import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import PersonalProgramsPage from "./index";

const auth = vi.hoisted(() => ({
  isAuthenticated: false,
  user: null as { role_code: string } | null,
}));

const getPublicConfig = vi.hoisted(() => vi.fn<() => Promise<{ enabled: boolean }>>());

vi.mock("@hooks/useAuth", () => ({ default: () => auth }));
vi.mock("@services", () => ({
  xbkPublicConfigApi: {
    get: getPublicConfig,
  },
}));

function Destination() {
  return <p data-testid="destination">{useLocation().pathname}</p>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/personal-programs"]}>
      <Routes>
        <Route path="/personal-programs" element={<PersonalProgramsPage />} />
        <Route path="*" element={<Destination />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  auth.isAuthenticated = false;
  auth.user = null;
  getPublicConfig.mockReset();
});

describe("PersonalProgramsPage", () => {
  it("加载态展示紧凑骨架屏，普通用户页头无管理按钮与状态角标", () => {
    getPublicConfig.mockReturnValue(new Promise(() => undefined));
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "个人程序" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "正在加载个人程序" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(screen.queryByRole("button", { name: /程序管理/ })).toBeNull();
    expect(screen.queryByText(/可用程序|状态检测中/)).toBeNull();
  });

  it("开放态展示简洁 XBK 入口，支持新标签页打开与直接进入应用", async () => {
    getPublicConfig.mockResolvedValue({ enabled: true });
    const { container } = renderPage();

    expect(
      await screen.findByRole("heading", { level: 2, name: "校本课（XBK）处理系统" }),
    ).toBeInTheDocument();
    expect(screen.getByText("选课导入、分班统计与导出")).toBeInTheDocument();

    // 确认已删除旧版冗余说明区、套娃展卡与多余功能胶囊
    expect(screen.queryByText(/工作台概述|标准作业流程|工作台规格|统一鉴权与开关管控/)).toBeNull();
    expect(screen.queryByText(/Excel 导入|智能分班|名单导出/)).toBeNull();
    expect(container.querySelector(".pp-showcase")).toBeNull();
    expect(container.querySelector("img")).toBeNull();

    const newTabLink = screen.getByRole("link", { name: /新标签页打开/ });
    expect(newTabLink).toHaveAttribute("href", "/xbk");
    expect(newTabLink).toHaveAttribute("target", "_blank");
    expect(newTabLink).toHaveAttribute("rel", "noopener noreferrer");

    fireEvent.click(screen.getByRole("button", { name: /进入应用/ }));
    expect(screen.getByTestId("destination")).toHaveTextContent("/xbk");
  });

  it("未开放态对普通用户显示返回首页，对 super_admin 显示程序管理入口", async () => {
    getPublicConfig.mockResolvedValue({ enabled: false });
    const guestView = renderPage();

    expect(await screen.findByText("暂无已开放的个人程序")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /程序管理/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /返回首页/ }));
    expect(screen.getByTestId("destination")).toHaveTextContent("/home");
    guestView.unmount();

    auth.isAuthenticated = true;
    auth.user = { role_code: "super_admin" };
    getPublicConfig.mockResolvedValue({ enabled: false });
    renderPage();

    expect(await screen.findByText("暂无已开放的个人程序")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "程序管理" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "前往程序管理" }));
    expect(screen.getByTestId("destination")).toHaveTextContent("/admin/personal-programs");
  });

  it("super_admin 点击页头程序管理按钮跳转后台配置页", async () => {
    auth.isAuthenticated = true;
    auth.user = { role_code: "super_admin" };
    getPublicConfig.mockResolvedValue({ enabled: true });
    renderPage();

    await screen.findByRole("heading", { level: 2, name: "校本课（XBK）处理系统" });
    fireEvent.click(screen.getByRole("button", { name: "程序管理" }));
    expect(screen.getByTestId("destination")).toHaveTextContent("/admin/personal-programs");
  });

  it("请求失败时展示错误状态，点击重试重新请求并恢复入口", async () => {
    getPublicConfig
      .mockRejectedValueOnce(new Error("network error"))
      .mockResolvedValueOnce({ enabled: true });
    renderPage();

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("加载失败")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /重试/ }));

    await waitFor(() => {
      expect(getPublicConfig).toHaveBeenCalledTimes(2);
    });
    expect(
      await screen.findByRole("heading", { level: 2, name: "校本课（XBK）处理系统" }),
    ).toBeInTheDocument();
  });
});
