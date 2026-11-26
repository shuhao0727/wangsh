import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "@layouts/AdminLayout";
import AdminDashboard from "@pages/Admin/Dashboard";
import AdminArticles from "@pages/Admin/Articles";
import AdminUsers from "@pages/Admin/Users";
import type * as UseAuthModule from "@hooks/useAuth";

const mock = vi.hoisted(() => ({ get: vi.fn(), users: vi.fn(), articles: vi.fn() }));
vi.mock("@services", () => ({
  api: { client: { get: mock.get } }, config: { apiUrl: "/api/v1" },
  articleApi: { listArticles: mock.articles }, categoryApi: { listCategories: async () => ({ data: { categories: [] } }) },
}));
vi.mock("@services/users", () => ({ userApi: { getUsers: mock.users, getUsersStats: async () => ({ total: 2, inactive: 1, active: 1 }) } }));
vi.mock("@hooks/useAuth", async (original) => ({
  ...await original<typeof UseAuthModule>(),
  default: () => ({ user: { id: 1, role_code: "super_admin" }, isAuthenticated: true, isLoading: false, isStaff: () => true, isLoggedIn: () => true }),
}));
vi.mock("@hooks/useBreakpoint", () => ({ useBreakpoint: () => ({ md: true, lg: true }) }));
vi.mock("@hooks/useAdminSSE", () => ({ useAdminSSE: () => undefined }));

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={["/admin/dashboard"]}>
    <Routes><Route element={<AdminLayout />}>
      <Route path="/admin/dashboard" element={<AdminDashboard />} />
      <Route path="/admin/users" element={<AdminUsers />} />
      <Route path="/admin/articles" element={<AdminArticles />} />
    </Route></Routes>
  </MemoryRouter></QueryClientProvider>);
}
const open = async (name: string | RegExp) => userEvent.click(await screen.findByRole("link", { name }));
const select = (name: string) => screen.getByRole("combobox", { name });
const article = (id: number, title: string, published: boolean) => ({ id, title, slug: `article-${id}`, published, updated_at: "2026-01-01" });

beforeEach(() => {
  vi.clearAllMocks();
  mock.get.mockImplementation(async (path: string) => ({ data: path === "/health" ? { status: "healthy" } : { counts: { users: 2, articles: 21, agents: 1 } } }));
  mock.users.mockImplementation(async ({ is_active }: { is_active?: boolean }) => {
    const users = [true, false].map((active, i) => ({ id: i + 1, role_code: "student", full_name: active ? "在用测试账号" : "停用测试账号", is_active: active }))
      .filter(u => is_active === undefined || u.is_active === is_active);
    return { users, total: users.length };
  });
  mock.articles.mockImplementation(async ({ page }: { page: number }) => ({
    data: { total: 21, articles: page === 2 ? [article(21, "下一页草稿", false)] : [article(1, "已发布测试文章", true)] },
  }));
});
afterEach(cleanup);

describe("dashboard shortcuts through the real lists", () => {
  it("opens inactive users on the first request, resets there, and re-enters the unfiltered total", async () => {
    mount();
    await open("停用账号");
    expect(await screen.findByText("停用测试账号")).toBeInTheDocument();
    expect(mock.users.mock.calls[0][0]).toMatchObject({ skip: 0, is_active: false });
    expect(select("按用户状态筛选")).toHaveTextContent("停用");
    expect(screen.queryByText("在用测试账号")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "重置筛选和选择" }));
    expect(await screen.findByText("在用测试账号")).toBeInTheDocument();
    await open("返回管理后台首页");
    await open("停用账号");
    await screen.findByText("停用测试账号");
    await open("返回管理后台首页");
    await open(/用户总数/);
    expect(select("按用户状态筛选")).toHaveTextContent("全部状态");
    expect(await screen.findByText("在用测试账号")).toBeInTheDocument();
    expect(mock.users.mock.lastCall?.[0].is_active).toBeUndefined();
  });

  it("shows only drafts, paginates past a page without a draft, then opens the total without the filter", async () => {
    mount();
    await open("文章草稿（按页筛选）");
    expect(await screen.findByText("本页没有符合条件的草稿")).toBeInTheDocument();
    expect(select("按发布状态筛选")).toHaveTextContent("本页草稿");
    expect(screen.queryByText("已发布测试文章")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "下一页" }));
    expect(await screen.findByText("下一页草稿")).toBeInTheDocument();
    expect(mock.articles.mock.lastCall?.[0]).toMatchObject({ page: 2, published_only: false });
    await open("返回管理后台首页");
    await open(/文章总数/);
    expect(select("按发布状态筛选")).toHaveTextContent("全部状态");
    await waitFor(() => expect(screen.getByText("已发布测试文章")).toBeInTheDocument());
  });

  it.each(["停用账号", "文章草稿（按页筛选）"])("shows the request failure on %s and retries the filtered list", async label => {
    const users = label === "停用账号";
    (users ? mock.users : mock.articles).mockRejectedValueOnce(new Error("unavailable"));
    mount();
    await open(label);
    const failure = await screen.findByRole("alert");
    expect(failure).toHaveTextContent(users ? "无法加载用户列表" : "无法加载文章列表");
    await userEvent.click(within(failure).getByRole("button", { name: "重试" }));
    expect(await screen.findByText(users ? "停用测试账号" : "本页没有符合条件的草稿")).toBeInTheDocument();
  });
});
