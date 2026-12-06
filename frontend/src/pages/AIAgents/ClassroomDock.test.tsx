import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ClassroomDockPane,
  ClassroomDockProvider,
  ClassroomDockRail,
} from "./ClassroomDock";
import { useClassroomDockPanel } from "./ClassroomDockContext";

const DemoPane: React.FC<{ id: "discussion" | "classroom" | "assessment"; label: string }> = ({
  id,
  label,
}) => {
  const { open, openPanel, closePanel } = useClassroomDockPanel(id);
  return (
    <>
      <button type="button" onClick={openPanel}>
        {label}
      </button>
      <ClassroomDockPane open={open} title={label} icon={<span />} onClose={closePanel}>
        <div>{`${label}内容区`}</div>
      </ClassroomDockPane>
    </>
  );
};

describe("ClassroomDock", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders panels inside the unified right rail with mutual exclusion, width toggle, and Escape close", () => {
    render(
      <ClassroomDockProvider>
        <div>
          <DemoPane id="discussion" label="小组讨论" />
          <DemoPane id="classroom" label="课堂互动" />
        </div>
        <ClassroomDockRail />
      </ClassroomDockProvider>,
    );

    const rail = screen.getByLabelText("课堂任务侧栏");
    expect(rail).toHaveAttribute("aria-hidden", "true");

    fireEvent.click(screen.getByRole("button", { name: "小组讨论" }));
    expect(rail).toHaveAttribute("aria-hidden", "false");
    expect(rail).toHaveTextContent("小组讨论内容区");

    // 切换另一面板时互斥替换，不产生重叠浮窗
    fireEvent.click(screen.getByRole("button", { name: "课堂互动" }));
    expect(rail).toHaveTextContent("课堂互动内容区");
    expect(rail).not.toHaveTextContent("小组讨论内容区");

    // 支持切换宽屏视图并持久化
    fireEvent.click(screen.getByRole("button", { name: "切换宽屏视图" }));
    expect(screen.getByRole("button", { name: "切换标准宽度" })).toBeInTheDocument();

    // Esc 快捷收起侧栏
    fireEvent.keyDown(window, { key: "Escape" });
    expect(rail).toHaveAttribute("aria-hidden", "true");
  });

  it("does not close the dock on Escape while a dialog or alertdialog is open", () => {
    render(
      <ClassroomDockProvider>
        <div>
          <DemoPane id="discussion" label="小组讨论" />
          <div role="dialog" aria-label="嵌套弹窗">
            弹窗内容
          </div>
        </div>
        <ClassroomDockRail />
      </ClassroomDockProvider>,
    );

    const rail = screen.getByLabelText("课堂任务侧栏");
    fireEvent.click(screen.getByRole("button", { name: "小组讨论" }));
    expect(rail).toHaveAttribute("aria-hidden", "false");

    // 弹窗打开期间按 Escape，仅由弹窗自身处理，不连带关闭底层课堂侧栏
    fireEvent.keyDown(window, { key: "Escape" });
    expect(rail).toHaveAttribute("aria-hidden", "false");

    // 移除弹窗后再按 Escape 正常关闭侧栏
    screen.getByRole("dialog", { name: "嵌套弹窗" }).remove();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(rail).toHaveAttribute("aria-hidden", "true");
  });
});
