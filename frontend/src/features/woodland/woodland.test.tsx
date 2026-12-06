import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  getDaylightPhase,
  readWoodlandPreferences,
  syncWoodlandDocumentAttributes,
  useWoodlandPreferences,
  writeWoodlandPreferences,
} from "./preferences";
import { CelebrationBurst } from "./CelebrationBurst";
import { AnimatedNumber } from "@/components/Common/AnimatedNumber";
import { FloatingBulkBar } from "@/components/Admin/FloatingBulkBar";
import {
  getCategoryVisual,
  setCategoryCustomTone,
} from "@/pages/Articles/components/ArticleItem";

const PrefProbe: React.FC<{ id: string }> = ({ id }) => {
  const {
    soundEnabled,
    animalsEnabled,
    projectionMode,
    toggleSound,
    toggleAnimals,
    toggleProjection,
  } = useWoodlandPreferences();
  return (
    <div data-testid={`probe-${id}`}>
      <span data-testid={`sound-${id}`}>{soundEnabled ? "on" : "off"}</span>
      <span data-testid={`animals-${id}`}>{animalsEnabled ? "on" : "off"}</span>
      <span data-testid={`projection-${id}`}>{projectionMode ? "on" : "off"}</span>
      <button type="button" onClick={toggleSound}>
        toggle-sound-{id}
      </button>
      <button type="button" onClick={toggleAnimals}>
        toggle-animals-{id}
      </button>
      <button type="button" onClick={toggleProjection}>
        toggle-projection-{id}
      </button>
    </div>
  );
};

describe("Woodland Preferences & CelebrationBurst", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-ws-daylight");
    document.documentElement.removeAttribute("data-ws-projection");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("跨组件同步静音、小动物与投影模式偏好并持久化到 localStorage 与根属性", () => {
    render(
      <>
        <PrefProbe id="a" />
        <PrefProbe id="b" />
      </>,
    );

    expect(screen.getByTestId("sound-a")).toHaveTextContent("on");
    expect(screen.getByTestId("sound-b")).toHaveTextContent("on");
    expect(screen.getByTestId("projection-a")).toHaveTextContent("off");

    fireEvent.click(screen.getByRole("button", { name: "toggle-sound-a" }));
    expect(screen.getByTestId("sound-a")).toHaveTextContent("off");
    expect(screen.getByTestId("sound-b")).toHaveTextContent("off");
    expect(readWoodlandPreferences().soundEnabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "toggle-animals-b" }));
    expect(screen.getByTestId("animals-a")).toHaveTextContent("off");
    expect(screen.getByTestId("animals-b")).toHaveTextContent("off");
    expect(readWoodlandPreferences().animalsEnabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "toggle-projection-a" }));
    expect(screen.getByTestId("projection-a")).toHaveTextContent("on");
    expect(screen.getByTestId("projection-b")).toHaveTextContent("on");
    expect(readWoodlandPreferences().projectionMode).toBe(true);
    expect(document.documentElement.getAttribute("data-ws-projection")).toBe("on");
  });

  it("getDaylightPhase 按时段返回 morning / afternoon / evening 并同步至文档根节点", () => {
    expect(getDaylightPhase(8)).toBe("morning");
    expect(getDaylightPhase(14)).toBe("afternoon");
    expect(getDaylightPhase(19)).toBe("evening");
    syncWoodlandDocumentAttributes();
    expect(["morning", "afternoon", "evening"]).toContain(
      document.documentElement.getAttribute("data-ws-daylight"),
    );
  });

  it("CelebrationBurst 初始不挂载 DOM，触发时按偏好与 reduced-motion 决定是否渲染花瓣画布", () => {
    const { rerender } = render(<CelebrationBurst trigger={0} sound="none" />);
    expect(screen.queryByTestId("woodland-celebration-burst")).not.toBeInTheDocument();

    rerender(<CelebrationBurst trigger={1} sound="none" />);
    expect(screen.getByTestId("woodland-celebration-burst")).toBeInTheDocument();

    writeWoodlandPreferences({ animalsEnabled: false });
    rerender(<CelebrationBurst trigger={2} sound="none" />);
    expect(screen.queryByTestId("woodland-celebration-burst")).not.toBeInTheDocument();
  });

  it("AnimatedNumber 按千分位格式化初始值并支持前后缀与小数", () => {
    render(<AnimatedNumber value={1280} prefix="共 " suffix=" 条" />);
    expect(screen.getByText("共 1,280 条")).toBeInTheDocument();
  });

  it("FloatingBulkBar 在未选中时不挂载，选中后展示数量、操作按钮并支持一键清空", () => {
    const onClear = vi.fn();
    const { rerender } = render(
      <FloatingBulkBar count={0} unit="篇文章" onClear={onClear}>
        <button type="button">批量发布</button>
      </FloatingBulkBar>,
    );
    expect(screen.queryByRole("region", { name: "批量操作栏" })).not.toBeInTheDocument();

    rerender(
      <FloatingBulkBar count={3} unit="篇文章" onClear={onClear}>
        <button type="button">批量发布</button>
      </FloatingBulkBar>,
    );
    const bar = screen.getByRole("region", { name: "批量操作栏" });
    expect(bar).toHaveTextContent("已选 3 篇文章");
    expect(screen.getByRole("button", { name: "批量发布" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "取消选择" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("文章分类手动选色优先于自动语义匹配并支持恢复自动", () => {
    const sample = { slug: "custom-cat", name: "自定义测试" };
    const autoTone = getCategoryVisual(sample).tone;
    const overrideTone = autoTone === "warning" ? "violet" : "warning";

    setCategoryCustomTone(sample, overrideTone);
    expect(getCategoryVisual(sample).tone).toBe(overrideTone);

    setCategoryCustomTone(sample, null);
    expect(getCategoryVisual(sample).tone).toBe(autoTone);
  });
});
