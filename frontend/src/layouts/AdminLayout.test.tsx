import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "./AdminLayout";
import AdminEditorLayout from "./AdminEditorLayout";

const authState = vi.hoisted(() => ({ role: "admin" }));
vi.mock("@hooks/useAuth", () => ({
  default: () => ({
    user: { username: "synthetic-admin", role_code: authState.role },
    isLoggedIn: () => true,
    isStaff: () => true,
    logout: vi.fn(),
  }),
}));
vi.mock("@hooks/useAppMeta", () => ({
  default: () => ({ version: "test", envLabel: "synthetic" }),
}));
vi.mock("@/components/Common/PageTransitionShell", () => ({
  PageTransitionShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const layer = (name: string) => `z-[var(` + `--ws-z-${name}` + `)]`;
const sidebar = () => screen.getByRole("navigation", { name: "管理导航" });
const overlay = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("div")).find((el) => el.classList.contains(layer("overlay")));
const routeProbe = () => screen.getByTestId("current-route");

function RouteProbe() {
  return <output data-testid="current-route">{useLocation().pathname}{useLocation().search}</output>;
}

function Harness() {
  return <MemoryRouter initialEntries={["/admin/users"]}><AdminLayout /><RouteProbe /></MemoryRouter>;
}

beforeEach(() => { authState.role = "admin"; });
afterEach(cleanup);

describe("AdminLayout desktop sidebar", () => {
  it("keeps the desktop header layer, widths and collapse behavior without a backdrop", () => {
    const { container } = render(<Harness />);
    expect(sidebar()).toHaveClass(layer("header"));
    expect(sidebar()).not.toHaveClass(layer("floating-panel"));
    expect(sidebar()).toHaveStyle({ transform: "translateX(0)", boxShadow: "none" });
    expect(sidebar().style.width).toBe("var(--ws-sidebar-width)");
    expect((sidebar().nextElementSibling as HTMLElement).style.marginLeft).toBe("var(--ws-sidebar-width)");
    expect(screen.getByRole("heading", { level: 1, name: "用户管理" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "返回前台" })).toHaveAttribute("href", "/home");
    expect(overlay(container)).toBeUndefined();
    fireEvent.click(within(sidebar()).getByRole("button", { name: "信息学竞赛" }));
    expect(sidebar().style.width).toBe("var(--ws-sidebar-width)");
    fireEvent.click(within(sidebar()).getByRole("button", { name: "折叠侧栏" }));
    expect(sidebar()).toHaveClass(layer("header"));
    expect(sidebar()).toHaveStyle({ transform: "translateX(0)" });
    expect(sidebar().style.width).toBe("var(--ws-sidebar-collapsed-width)");
    expect((sidebar().nextElementSibling as HTMLElement).style.marginLeft).toBe("var(--ws-sidebar-collapsed-width)");
    expect(overlay(container)).toBeUndefined();
  });

  it("organizes the super admin menu into four flat sections in priority order and preserves the teacher KNN destination", () => {
    authState.role = "super_admin";
    const view = render(<Harness />);
    const regions = within(sidebar()).getAllByRole("region");
    expect(regions.map((region) => region.getAttribute("aria-label"))).toEqual([
      "AI 与平台",
      "学科与资源",
      "课堂教学",
      "平台概览",
    ]);
    for (const label of ["状态概览", "AI智能体", "用户管理", "智能体数据", "小组讨论", "自适应测评", "课堂互动", "课堂计划", "信息科技", "信息学竞赛", "个人程序", "文章管理", "系统设置"]) {
      expect(within(sidebar()).getByRole("button", { name: label })).toBeInTheDocument();
    }
    // 用户管理归属「AI 与平台」，系统设置归属「平台概览」
    const platformGroup = within(sidebar()).getByRole("region", { name: "AI 与平台" });
    expect(within(platformGroup).getByRole("button", { name: "用户管理" })).toBeInTheDocument();
    const overviewGroup = within(sidebar()).getByRole("region", { name: "平台概览" });
    expect(within(overviewGroup).getByRole("button", { name: "状态概览" })).toBeInTheDocument();
    expect(within(overviewGroup).getByRole("button", { name: "系统设置" })).toBeInTheDocument();
    expect(within(sidebar()).queryByRole("button", { name: "智能体" })).not.toBeInTheDocument();

    authState.role = "teacher";
    view.rerender(<Harness />);
    expect(within(sidebar()).queryByRole("region", { name: "AI 与平台" })).not.toBeInTheDocument();
    expect(within(sidebar()).getByRole("region", { name: "平台概览" })).toBeInTheDocument();
    expect(within(sidebar()).getByRole("button", { name: "状态概览" })).toBeInTheDocument();
    expect(within(sidebar()).queryByRole("button", { name: "系统设置" })).not.toBeInTheDocument();
    fireEvent.click(within(sidebar()).getByRole("button", { name: "信息科技" }));
    expect(routeProbe()).toHaveTextContent("/admin/it-technology?view=knn");
    expect(screen.queryByRole("button", { name: "文章管理" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "用户管理" })).not.toBeInTheDocument();
  });
});

describe("independent editor shell", () => {
  it.each([
    ["/admin/articles/editor/new", "新建文章", "/admin/articles"],
    ["/admin/informatics/editor/41", "编辑 Typst 笔记", "/admin/informatics"],
    ["/admin/assessment/editor/41", "编辑测评", "/admin/assessment"],
  ])("returns %s to its own list", (entry, title, list) => {
    render(<MemoryRouter initialEntries={[entry]}><Routes><Route element={<AdminEditorLayout />}><Route path="*" element={<RouteProbe />} /></Route></Routes></MemoryRouter>);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "返回列表" }));
    expect(routeProbe()).toHaveTextContent(list);
  });

  it("leaves the full viewport to the learning editor", () => {
    render(<MemoryRouter initialEntries={["/admin/it-technology/learning/knn"]}><AdminEditorLayout /></MemoryRouter>);
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
  });
});
