import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { copyTextSafe } from "./clipboard";
import { CourseClassroomLayout } from "./CourseClassroomLayout";
import { LabLogCompareStrip } from "./LabLogCompareStrip";
import { LessonHeaderBar } from "./LessonHeaderBar";
import { PythonArenaShell } from "./PythonArenaShell";
import { ReportStepShell } from "./ReportStepShell";

vi.mock("@hooks/useAuth", () => ({
  useOptionalAuth: () => ({ isLoading: false, isAuthenticated: false }),
}));

describe("五步课堂精修公共底座", () => {
  it("LessonHeaderBar 传入 coreQuestion 时常驻渲染核心问题锚定条", () => {
    render(
      <LessonHeaderBar
        step="intro"
        onSelectStep={vi.fn()}
        projectorMode={false}
        onToggleProjector={vi.fn()}
        coreQuestion="95% 准确率的体检模型为什么仍会被医院拒绝？"
      />,
    );
    expect(screen.getByText("核心问题")).toBeInTheDocument();
    expect(
      screen.getByText("95% 准确率的体检模型为什么仍会被医院拒绝？"),
    ).toBeInTheDocument();
  });

  it("LessonHeaderBar 在窄桌面下允许换行并保持右侧操作区右对齐", () => {
    render(
      <LessonHeaderBar
        step="intro"
        onSelectStep={vi.fn()}
        projectorMode={false}
        onToggleProjector={vi.fn()}
        rightSlot={<span data-testid="lesson-badge">第 0 课</span>}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "五步课堂流程" });
    const header = nav.parentElement;
    expect(header?.tagName).toBe("HEADER");
    expect(header?.className).toContain("flex-wrap");
    expect(header?.className).toContain("min-h-14");
    expect(nav.className).toContain("max-w-full");
    expect(screen.getByTestId("lesson-badge").parentElement?.className).toContain("ml-auto");
  });

  it("LabLogCompareStrip 在记录不足 2 组时提示控制变量，≥2 组时计算准确 Δ 差值", () => {
    const { rerender } = render(
      <LabLogCompareStrip
        items={[
          {
            id: "r1",
            label: "基线配置",
            metrics: [{ label: "召回率", value: 40, unit: "%", higherBetter: true }],
          },
        ]}
      />,
    );
    expect(screen.getByText(/当前已记录/)).toBeInTheDocument();

    rerender(
      <LabLogCompareStrip
        items={[
          {
            id: "r2",
            label: "调低阈值",
            metrics: [
              { label: "召回率", value: 92.5, unit: "%", higherBetter: true },
              { label: "总代价", value: 18, decimals: 0, higherBetter: false },
            ],
          },
          {
            id: "r1",
            label: "基线配置",
            metrics: [
              { label: "召回率", value: 40.0, unit: "%", higherBetter: true },
              { label: "总代价", value: 60, decimals: 0, higherBetter: false },
            ],
          },
        ]}
      />,
    );

    expect(screen.getByText("Δ +52.5%")).toBeInTheDocument();
    expect(screen.getByText("Δ -42")).toBeInTheDocument();
  });

  it("ReportStepShell 使用「回填实测数据框架」按钮触发数据回填", () => {
    const onChangeDraft = vi.fn();
    render(
      <ReportStepShell
        courseBadge="测试课程"
        lessonTitle="测试课题"
        cards={[{ label: "实验", value: "3 次", sub: "已记录" }]}
        sectionLabels={["实测现象", "对比规律", "应用反思"]}
        sectionPlaceholders={["p1", "p2", "p3"]}
        draft={{ groupName: "", members: "", section1: "", section2: "", section3: "" }}
        onChangeDraft={onChangeDraft}
        onGenerateAutoDraft={() => ({
          groupName: "",
          members: "",
          section1: "【实测数据】已测 3 组。\n【我们的结论】：",
          section2: "",
          section3: "",
        })}
        quizQuestions={[]}
        quizAnswers={{}}
        onSelectQuizAnswer={vi.fn()}
        lessonCompleted={false}
        onMarkLessonComplete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(onChangeDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        section1: "【实测数据】已测 3 组。\n【我们的结论】：",
      }),
    );
  });

  it("CourseClassroomLayout 支持桌面端收起/展开目录", () => {
    render(
      <MemoryRouter initialEntries={["/it-technology/ml?lesson=demo"]}>
        <CourseClassroomLayout
          courseKey="ml"
          courseTitle="测试课程"
          courseIcon={<span />}
          lessons={[
            {
              id: "demo",
              number: 1,
              moduleGroup: "基础",
              shortTitle: "示例课",
              title: "示例课",
              subtitle: "sub",
              scenarioTag: "tag",
              coreIdea: "idea",
              durationMinutes: 40,
              status: "ready",
              highlights: [],
            },
          ]}
          moduleGroups={["基础"]}
          defaultLessonId="demo"
          renderLesson={() => <div>课堂主体内容</div>}
          renderLegacyArchive={() => <div>归档</div>}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("课堂主体内容")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "收起课程目录" }));
    expect(screen.getByRole("button", { name: /展开课程目录/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /展开课程目录/ }));
    expect(screen.getByRole("button", { name: "收起课程目录" })).toBeInTheDocument();
  });

  it("PythonArenaShell 支持默认折叠思路提示与触屏/低配轻量编辑模式切换", () => {
    render(
      <PythonArenaShell
        helperName="ml_lab"
        levels={[
          {
            level: 1,
            title: "关卡1",
            goal: "实现示例函数",
            targetHint: "先检查输入边界再做归一化",
            blankCode: "def f(x):\n    return ___",
            solutionCode: "def f(x):\n    return x",
            buildHarness: (c) => c,
          },
        ]}
        sandboxTemplates={[{ id: "t1", label: "模板1", code: "print(1)" }]}
        sandboxHeaderInfo="沙盒说明"
        buildSandboxScript={(c) => c}
        runChallengeLabel="运行评测"
        passedLevels={[]}
        onPassLevel={vi.fn()}
      />,
    );

    expect(screen.queryByText(/思路提示：/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /需要思路提示/ }));
    expect(screen.getByText(/思路提示：先检查输入边界再做归一化/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /轻量编辑/ }));
    expect(screen.getByLabelText("轻量 Python 代码编辑器")).toBeInTheDocument();
  });

  it("copyTextSafe 在无 navigator.clipboard 的局域网 HTTP 环境下平滑回落", async () => {
    const originalExec = document.execCommand;
    const execMock = vi.fn().mockReturnValue(true);
    document.execCommand = execMock;
    const ok = await copyTextSafe("hello lan");
    expect(ok).toBe(true);
    document.execCommand = originalExec;
  });
});
