import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RollCallPlayer from "./RollCallPlayer";
import { dianmingApi, type DianmingClass, type DianmingStudent } from "@/services/xxjs/dianming";
import { showMessage } from "@/lib/toast";

vi.mock("@/services/xxjs/dianming", () => ({
  dianmingApi: {
    listStudents: vi.fn(),
  },
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

const CLASS_RECORD: DianmingClass = {
  year: "2026",
  class_name: "高一(1)班",
  count: 4,
};

const SAMPLE_STUDENTS: DianmingStudent[] = [
  { id: 1, year: "2026", class_name: "高一(1)班", student_name: "林沐晴", student_no: "01", created_at: "2026-09-01" },
  { id: 2, year: "2026", class_name: "高一(1)班", student_name: "陈子墨", student_no: "02", created_at: "2026-09-01" },
  { id: 3, year: "2026", class_name: "高一(1)班", student_name: "苏知夏", student_no: "03", created_at: "2026-09-01" },
  { id: 4, year: "2026", class_name: "高一(1)班", student_name: "顾云舟", student_no: "04", created_at: "2026-09-01" },
];

describe("RollCallPlayer (Forest Gachapon)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("loads class students and displays grade/class label with remaining pool count", async () => {
    vi.mocked(dianmingApi.listStudents).mockResolvedValueOnce(SAMPLE_STUDENTS);
    render(<RollCallPlayer record={CLASS_RECORD} onBack={vi.fn()} />);

    expect(await screen.findByText("高一(1)班")).toBeInTheDocument();
    expect(screen.getByText("2026级")).toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.className === "it-gacha-pool-count" && /待抽\s*4\s*\/\s*4\s*人/.test(el.textContent || "")),
    ).toBeInTheDocument();
    expect(dianmingApi.listStudents).toHaveBeenCalledWith("2026", "高一(1)班");
  });

  it("completes single draw, opens reveal modal, updates remaining count and recent picks", async () => {
    vi.mocked(dianmingApi.listStudents).mockResolvedValueOnce(SAMPLE_STUDENTS);
    vi.spyOn(Math, "random").mockReturnValue(0);

    render(<RollCallPlayer record={CLASS_RECORD} onBack={vi.fn()} />);
    await screen.findByText("高一(1)班");

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /扭一颗幸运蛋/ }));
    expect(screen.getByRole("button", { name: /扭蛋转动中/ })).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(1550);
    });

    const revealDialog = screen.getByRole("dialog", { name: "幸运扭蛋中签结果" });
    expect(revealDialog).toBeInTheDocument();
    expect(within(revealDialog).getByText("幸运扭蛋已开启")).toBeInTheDocument();
    expect(within(revealDialog).getByText("林沐晴")).toBeInTheDocument();

    expect(
      screen.getByText((_, el) => el?.className === "it-gacha-pool-count" && /待抽\s*3\s*\/\s*4\s*人/.test(el.textContent || "")),
    ).toBeInTheDocument();

    const historyStrip = screen.getByLabelText("本轮已抽中");
    expect(within(historyStrip).getByText("1 人")).toBeInTheDocument();
    expect(within(historyStrip).getByText("林沐晴")).toBeInTheDocument();
  });

  it("supports 3-draw multi-pick and records timestamped entry in drawer history", async () => {
    vi.mocked(dianmingApi.listStudents).mockResolvedValueOnce(SAMPLE_STUDENTS);
    vi.spyOn(Math, "random").mockReturnValue(0);

    render(<RollCallPlayer record={CLASS_RECORD} onBack={vi.fn()} />);
    await screen.findByText("高一(1)班");

    fireEvent.click(screen.getByRole("button", { name: "3 连抽" }));
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /扭 3 颗幸运蛋/ }));

    await act(async () => {
      vi.advanceTimersByTime(1550);
    });

    const revealDialog = screen.getByRole("dialog", { name: "幸运扭蛋中签结果" });
    expect(within(revealDialog).getByText("林沐晴")).toBeInTheDocument();
    expect(within(revealDialog).getByText("陈子墨")).toBeInTheDocument();
    expect(within(revealDialog).getByText("苏知夏")).toBeInTheDocument();

    fireEvent.click(within(revealDialog).getByRole("button", { name: "好的" }));
    fireEvent.click(screen.getByRole("button", { name: /名单与记录/ }));

    const drawer = screen.getByRole("dialog", { name: "班级名单与抽签记录" });
    fireEvent.click(within(drawer).getByRole("tab", { name: /抽签记录/ }));

    expect(within(drawer).getByText("林沐晴、陈子墨、苏知夏")).toBeInTheDocument();
  });

  it("auto-restarts round when noRepeat exhausts pool and resets full pool on resetRound", async () => {
    vi.mocked(dianmingApi.listStudents).mockResolvedValueOnce(SAMPLE_STUDENTS.slice(0, 2));
    vi.spyOn(Math, "random").mockReturnValue(0);

    render(<RollCallPlayer record={{ ...CLASS_RECORD, count: 2 }} onBack={vi.fn()} />);
    await screen.findByText("高一(1)班");

    vi.useFakeTimers();

    // First draw: picks 林沐晴 (remaining 1/2)
    fireEvent.click(screen.getByRole("button", { name: /扭一颗幸运蛋/ }));
    await act(async () => {
      vi.advanceTimersByTime(1550);
    });
    fireEvent.click(screen.getByRole("button", { name: "好的" }));

    // Second draw: picks 陈子墨 (remaining 0/2)
    fireEvent.click(screen.getByRole("button", { name: /扭一颗幸运蛋/ }));
    await act(async () => {
      vi.advanceTimersByTime(1550);
    });
    expect(
      screen.getByText((_, el) => el?.className === "it-gacha-pool-count" && /待抽\s*0\s*\/\s*2\s*人/.test(el.textContent || "")),
    ).toBeInTheDocument();

    // Third draw triggers automatic new round
    fireEvent.click(screen.getByRole("button", { name: "再扭一颗" }));
    expect(showMessage.info).toHaveBeenCalledWith("全班已轮抽一轮，已自动开启新一轮");
    await act(async () => {
      vi.advanceTimersByTime(1550);
    });
    expect(
      screen.getByText((_, el) => el?.className === "it-gacha-pool-count" && /待抽\s*1\s*\/\s*2\s*人/.test(el.textContent || "")),
    ).toBeInTheDocument();

    // Explicit reset restores 2/2 and closes reveal modal
    fireEvent.click(screen.getByRole("button", { name: /重置本轮/ }));
    expect(screen.queryByRole("dialog", { name: "幸运扭蛋中签结果" })).not.toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.className === "it-gacha-pool-count" && /待抽\s*2\s*\/\s*2\s*人/.test(el.textContent || "")),
    ).toBeInTheDocument();
  });

  it("allows skipping and restoring absent students in roster drawer", async () => {
    vi.mocked(dianmingApi.listStudents).mockResolvedValueOnce(SAMPLE_STUDENTS);
    vi.spyOn(Math, "random").mockReturnValue(0);

    render(<RollCallPlayer record={CLASS_RECORD} onBack={vi.fn()} />);
    await screen.findByText("高一(1)班");

    fireEvent.click(screen.getByRole("button", { name: /名单与记录/ }));
    const drawer = screen.getByRole("dialog", { name: "班级名单与抽签记录" });

    // Skip 林沐晴 (index 0)
    fireEvent.click(within(drawer).getByRole("button", { name: "跳过 林沐晴" }));
    expect(
      screen.getByText((_, el) => el?.className === "it-gacha-pool-count" && /待抽\s*3\s*\/\s*3\s*人/.test(el.textContent || "")),
    ).toBeInTheDocument();
    expect(within(drawer).getByText("本节跳过")).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole("button", { name: "关闭抽屉" }));

    // Next draw must NOT pick skipped 林沐晴; Math.random=0 picks 陈子墨
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /扭一颗幸运蛋/ }));
    await act(async () => {
      vi.advanceTimersByTime(1550);
    });
    const revealDialog = screen.getByRole("dialog", { name: "幸运扭蛋中签结果" });
    expect(within(revealDialog).getByText("陈子墨")).toBeInTheDocument();

    // Restore 林沐晴 in roster drawer
    fireEvent.click(within(revealDialog).getByRole("button", { name: "好的" }));
    fireEvent.click(screen.getByRole("button", { name: /名单与记录/ }));
    const reopenedDrawer = screen.getByRole("dialog", { name: "班级名单与抽签记录" });
    fireEvent.click(within(reopenedDrawer).getByRole("button", { name: "恢复 林沐晴" }));
    expect(
      screen.getByText((_, el) => el?.className === "it-gacha-pool-count" && /待抽\s*3\s*\/\s*4\s*人/.test(el.textContent || "")),
    ).toBeInTheDocument();
  });

  it("supports Space to spin (ignored when drawer open) and Escape to close modal/drawer", async () => {
    vi.mocked(dianmingApi.listStudents).mockResolvedValueOnce(SAMPLE_STUDENTS);
    vi.spyOn(Math, "random").mockReturnValue(0);

    render(<RollCallPlayer record={CLASS_RECORD} onBack={vi.fn()} />);
    await screen.findByText("高一(1)班");

    // Open drawer -> Space should NOT spin
    fireEvent.click(screen.getByRole("button", { name: /名单与记录/ }));
    expect(screen.getByRole("dialog", { name: "班级名单与抽签记录" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.queryByRole("button", { name: /扭蛋转动中/ })).not.toBeInTheDocument();

    // Escape closes drawer
    fireEvent.keyDown(window, { key: "Escape", code: "Escape" });
    expect(screen.queryByRole("dialog", { name: "班级名单与抽签记录" })).not.toBeInTheDocument();

    // Space triggers spin when drawer closed
    vi.useFakeTimers();
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByRole("button", { name: /扭蛋转动中/ })).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(1550);
    });
    expect(screen.getByRole("dialog", { name: "幸运扭蛋中签结果" })).toBeInTheDocument();

    // Escape closes reveal modal
    fireEvent.keyDown(window, { key: "Escape", code: "Escape" });
    expect(screen.queryByRole("dialog", { name: "幸运扭蛋中签结果" })).not.toBeInTheDocument();
  });

  it("renders error state on load failure and recovers when clicking retry", async () => {
    vi.mocked(dianmingApi.listStudents)
      .mockRejectedValueOnce(new Error("network error"))
      .mockResolvedValueOnce(SAMPLE_STUDENTS);

    render(<RollCallPlayer record={CLASS_RECORD} onBack={vi.fn()} />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("班级名单加载失败");

    fireEvent.click(screen.getByRole("button", { name: /重新加载名单/ }));
    await waitFor(() => expect(dianmingApi.listStudents).toHaveBeenCalledTimes(2));

    expect(
      await screen.findByText((_, el) => el?.className === "it-gacha-pool-count" && /待抽\s*4\s*\/\s*4\s*人/.test(el.textContent || "")),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
