import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ReactPlanningLesson } from "./ReactPlanningLesson";
import { REACT_PLANNING_QUIZ_QUESTIONS, simulatePlanningRun } from "./reactPlanningEngine";

vi.mock("@hooks/useAuth", () => ({
  useOptionalAuth: () => ({ isLoading: false, isAuthenticated: false }),
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

describe("第 5 课《自主规划（ReAct 循环）》引擎与五步课堂", () => {
  it("暴雨下静态剧本翻车；ReAct 动态改签体育馆或二级备选 B203；MAX_STEPS=1 触发熔断止损", () => {
    const staticRain = simulatePlanningRun({
      weather: "rainstorm",
      indoorGymOpen: true,
      mode: "static_plan",
      maxSteps: 4,
    });
    expect(staticRain.planSafe).toBe(false);

    const reactGym = simulatePlanningRun({
      weather: "rainstorm",
      indoorGymOpen: true,
      mode: "react_dynamic",
      maxSteps: 4,
    });
    expect(reactGym.planSafe).toBe(true);
    expect(reactGym.finalVenue).toContain("校体育馆");

    const reactBackup = simulatePlanningRun({
      weather: "rainstorm",
      indoorGymOpen: false,
      mode: "react_dynamic",
      maxSteps: 4,
    });
    expect(reactBackup.planSafe).toBe(true);
    expect(reactBackup.finalVenue).toContain("B203");

    const guardOne = simulatePlanningRun({
      weather: "rainstorm",
      indoorGymOpen: true,
      mode: "react_dynamic",
      maxSteps: 1,
    });
    expect(guardOne.guardTriggered).toBe(true);
    expect(guardOne.stepsUsed).toBe(1);

    const sunnyFlap = simulatePlanningRun({
      weather: "sunny",
      indoorGymOpen: true,
      mode: "react_dynamic",
      maxSteps: 5,
      simulateApiFlap: true,
    });
    const stepNos = sunnyFlap.steps.map((s) => s.stepNo);
    expect(new Set(stepNos).size).toBe(stepNos.length);
    expect(stepNos).toEqual([1, 2, 3, 4]);
  });

  it("微检验题库共 5 道 4 选项题目且答案序列 BACDA 合法均衡", () => {
    expect(REACT_PLANNING_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of REACT_PLANNING_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(REACT_PLANNING_QUIZ_QUESTIONS.map((q) => q.answer).join("")).toBe("BACDA");
    expect(new Set(REACT_PLANNING_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("走通 5 步课堂，支持 Step 3 四页互动、实时横幅回退、双关通关及一键重置", () => {
    localStorage.clear();
    render(
      <MemoryRouter>
        <ReactPlanningLesson completed={false} onMarkComplete={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(
        "原定户外活动突然遭遇暴雨，又碰上体育馆被占满——ReAct 如何靠「思考→行动→观察」动态改计划，MAX_STEPS 护栏又在防什么失控？",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /ReAct 动态循环（边想边查实时改签）/ }));
    expect(screen.getAllByText(/ReAct 动态重规划成功/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /^2\s*小组探究$/ }));
    expect(screen.getByText(/步数保险丝刻度条/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^3\s*理论讲解$/ }));
    expect(screen.getByText(/为什么「一次写死剧本」在突发暴雨下一定会翻车/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /02\s*ReAct 逐帧播放器/ }));
    fireEvent.click(screen.getByRole("button", { name: "4/4" }));
    expect(screen.getByText(/安全落地：改签至「B203 多媒体汇报厅」/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    fireEvent.click(screen.getByRole("button", { name: /启用 ReAct 重规划/ }));
    fireEvent.change(screen.getByLabelText("关卡 1 步数预算"), { target: { value: "4" } });
    expect(screen.getByText(/闯关 1 已达成/)).toBeInTheDocument();

    // 实时横幅回退校验：切回静态计划后内部横幅应立即回退
    fireEvent.click(screen.getByRole("button", { name: /静态计划/ }));
    expect(screen.queryByText(/闯关 1 已达成/)).not.toBeInTheDocument();
    expect(screen.getByText(/请先开启 ReAct 重规划/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /关卡 2：接口故障抽风用 MAX_STEPS ≤ 3 及时止损/ }));
    fireEvent.change(screen.getByLabelText("关卡 2 护栏上限"), { target: { value: "3" } });
    expect(screen.getByText(/闯关 2 已达成/)).toBeInTheDocument();

    // 实时横幅回退校验：调回 MAX_STEPS=5 后内部横幅应立即回退
    fireEvent.change(screen.getByLabelText("关卡 2 护栏上限"), { target: { value: "5" } });
    expect(screen.queryByText(/闯关 2 已达成/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /校园自主规划实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（1）/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("实验室 MAX_STEPS"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    expect(screen.getByText(/实验台账（2）/)).toBeInTheDocument();
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^5\s*小组汇报$/ }));
    expect(screen.getByText(/当堂微检验/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getByDisplayValue(/实验台账已记录 2 组/)).toBeInTheDocument();
    expect(screen.getAllByDisplayValue(/【我们的结论】/).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.getAllByText(/静态硬编码计划翻车/).length).toBeGreaterThan(0);
  });
});
