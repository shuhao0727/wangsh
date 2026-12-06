import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import QuietTreePage from "./index";

vi.mock("@hooks/useAuth", () => ({
  default: () => ({ isAuthenticated: true, user: { id: 1, role_code: "teacher" } }),
}));

vi.mock("@/services/xxjs/dianming", () => ({
  dianmingApi: {
    listClasses: vi.fn().mockResolvedValue([
      { year: 2026, class_name: "高一(3)班", count: 40 },
    ]),
  },
}));

describe("QuietTreePage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("渲染安静树主界面、分贝仪表盘与模拟测试控制区", () => {
    render(
      <MemoryRouter initialEntries={["/it-technology/quiet-tree"]}>
        <QuietTreePage />
      </MemoryRouter>,
    );

    expect(screen.getByText("安静树")).toBeInTheDocument();
    expect(screen.getByLabelText("实时分贝仪表盘")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "声音模拟测试模式" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "暂停" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "保存记录" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "重新种植" })).toBeInTheDocument();
  });

  it("支持打开参数调节与班级成长档案抽屉，并可保存记录", () => {
    render(
      <MemoryRouter initialEntries={["/it-technology/quiet-tree"]}>
        <QuietTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "参数与氛围调节" }));
    expect(screen.getByText("玉露晨光")).toBeInTheDocument();
    expect(screen.getByText("午后暖阳")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "关闭设置抽屉" }));

    fireEvent.click(screen.getByRole("button", { name: "保存记录" }));
    expect(screen.getByRole("dialog", { name: "保存本次班级成长记录" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "确认保存" }));

    fireEvent.click(screen.getByRole("button", { name: "班级成长档案与排行榜" }));
    const drawer = screen.getByLabelText("班级成长档案");
    expect(within(drawer).getByText("班级成长档案")).toBeInTheDocument();
    expect(within(drawer).getByText("1")).toBeInTheDocument();
    expect(within(drawer).getByRole("button", { name: "备份" })).toBeInTheDocument();
    expect(within(drawer).getByRole("button", { name: "导入" })).toBeInTheDocument();
  });

  it("支持一键校准当前环境为安静基准并更新麦克风偏移", () => {
    render(
      <MemoryRouter initialEntries={["/it-technology/quiet-tree"]}>
        <QuietTreePage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "参数与氛围调节" }));
    const offsetSlider = screen.getByLabelText("麦克风分贝偏移") as HTMLInputElement;
    fireEvent.change(offsetSlider, { target: { value: "-10" } });
    expect(offsetSlider.value).toBe("-10");

    const calibrateBtn = screen.getByRole("button", { name: /设为安静基准/ });
    fireEvent.click(calibrateBtn);
    expect(Number(offsetSlider.value)).not.toBe(-10);
  });
});
