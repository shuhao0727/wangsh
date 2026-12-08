import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { config } from "@services/config";
import HomePage from "./index";

const auth = vi.hoisted(() => ({
  user: null as { role_code: string } | null,
  isLoggedIn: vi.fn(() => false),
  getDisplayName: vi.fn(() => ""),
  isLoading: false,
}));

const appMeta = vi.hoisted(() => ({
  version: "2.2.13",
}));

vi.mock("@hooks/useAuth", () => ({ default: () => auth }));
vi.mock("@hooks/useAppMeta", () => ({ default: () => ({ version: appMeta.version, envLabel: "测试环境" }) }));

function Destination() {
  return <p>{useLocation().pathname}</p>;
}

function openHome() {
  return render(
    <MemoryRouter initialEntries={["/home"]}>
      <Routes>
        <Route path="/home" element={<HomePage />} />
        <Route path="*" element={<Destination />} />
      </Routes>
    </MemoryRouter>,
  );
}

const resolvedLinks = { difyUrl: config.difyUrl, nasUrl: config.nasUrl };

afterEach(() => {
  cleanup();
  auth.user = null;
  auth.isLoggedIn.mockReturnValue(false);
  auth.getDisplayName.mockReturnValue("");
  appMeta.version = "2.2.13";
  Object.assign(config, resolvedLinks);
});

it("学习入口按顶栏顺序前往五个原路由（包含信息科技与个人程序）", () => {
  const modules = [
    ["AI 智能体", "/ai-agents"],
    ["信息科技", "/it-technology"],
    ["信息学竞赛", "/informatics"],
    ["个人程序", "/personal-programs"],
    ["文章", "/articles"],
  ];
  for (const [name, path] of modules) {
    const page = openHome();
    const nav = within(screen.getByRole("navigation", { name: "学习入口" }));
    fireEvent.click(nav.getByRole("link", { name: new RegExp(name) }));
    expect(screen.getByText(path)).toBeInTheDocument();
    page.unmount();
  }
});

it("访客可见版本、神经网络交互与配置服务解析的两个外链", () => {
  openHome();
  expect(screen.getByRole("heading", { name: /欢迎来学习，访客/ })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "神经网络怎样认出数字？" })).toBeInTheDocument();
  expect(screen.getByText("v2.2.13")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Dify AI" })).toHaveAttribute("href", resolvedLinks.difyUrl);
  expect(screen.getByRole("link", { name: "NAS" })).toHaveAttribute("href", resolvedLinks.nasUrl);
});

it("版本号为占位符 – 或空字符串时不渲染 v–", () => {
  appMeta.version = "–";
  const page = openHome();
  expect(screen.queryByText(/^v/)).toBeNull();
  page.unmount();

  appMeta.version = "";
  openHome();
  expect(screen.queryByText(/^v/)).toBeNull();
});

it("服务返回空地址时不显示对应外链，其他链接仍采用配置地址", () => {
  Object.assign(config, { difyUrl: "", nasUrl: "https://nas.example.test/" });
  openHome();
  const link = screen.getByRole("link", { name: "NAS" });
  expect(link).toHaveAttribute("href", "https://nas.example.test/");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(screen.queryByRole("link", { name: "Dify AI" })).toBeNull();
});

it("登录后显示真实称呼、角色及 Dify 入口", () => {
  auth.user = { role_code: "teacher" };
  auth.isLoggedIn.mockReturnValue(true);
  auth.getDisplayName.mockReturnValue("林老师");
  config.difyUrl = "https://dify.example.test/";
  openHome();
  expect(screen.getByRole("heading", { name: /，林老师/ })).toBeInTheDocument();
  expect(screen.getByText("教师")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Dify AI" })).toHaveAttribute("href", "https://dify.example.test/");
});

it("顶部保持精简，不渲染冗余营销文案与重复行动按钮", () => {
  openHome();
  expect(screen.queryByText(/课程讲义、互动实验/)).toBeNull();
  expect(screen.queryByText(/WangSh · 学习工作台/)).toBeNull();
  expect(screen.queryByRole("button", { name: /开始 AI 对话/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /浏览信息技术/ })).toBeNull();
  expect(screen.queryByText(/方向键移动 · 空格或回车编辑/)).toBeNull();
  expect(screen.queryByText(/点亮像素或给 0 添一横/)).toBeNull();
});

function OutletContextWrapper({
  navFlagVisibility,
}: {
  navFlagVisibility: Record<string, boolean | undefined>;
}) {
  return <Outlet context={{ navFlagVisibility }} />;
}

it("学习入口根据父布局传递的导航开关状态显示或隐藏个人程序卡片", () => {
  const hiddenView = render(
    <MemoryRouter initialEntries={["/home"]}>
      <Routes>
        <Route
          element={
            <OutletContextWrapper
              navFlagVisibility={{ personal_programs_nav_enabled: false }}
            />
          }
        >
          <Route path="/home" element={<HomePage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

  const hiddenNav = within(screen.getByRole("navigation", { name: "学习入口" }));
  expect(hiddenNav.queryByRole("link", { name: /个人程序/ })).toBeNull();
  expect(hiddenNav.getByRole("link", { name: /AI 智能体/ })).toBeInTheDocument();
  hiddenView.unmount();

  render(
    <MemoryRouter initialEntries={["/home"]}>
      <Routes>
        <Route
          element={
            <OutletContextWrapper
              navFlagVisibility={{ personal_programs_nav_enabled: true }}
            />
          }
        >
          <Route path="/home" element={<HomePage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

  const visibleNav = within(screen.getByRole("navigation", { name: "学习入口" }));
  expect(visibleNav.getByRole("link", { name: /个人程序/ })).toBeInTheDocument();
});
