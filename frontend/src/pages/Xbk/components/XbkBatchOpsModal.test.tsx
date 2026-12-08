import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { XbkBatchOpsModal } from "./XbkBatchOpsModal";
import { xbkDataApi } from "@services";

vi.mock("@services", () => ({
  xbkDataApi: {
    batchSelections: vi.fn(),
    batchTransferStudents: vi.fn(),
    clonePeriod: vi.fn(),
  },
}));
vi.mock("@/lib/toast", () => ({
  showMessage: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

describe("XbkBatchOpsModal", () => {
  it("runs selection dry-run preview before enabling confirm execute", async () => {
    vi.mocked(xbkDataApi.batchSelections)
      .mockResolvedValueOnce({
        action: "assign",
        dry_run: true,
        total_candidates: 1,
        affected: 1,
        inserted: 1,
        updated: 0,
        skipped: 0,
        items: [
          {
            student_no: "S1",
            name: "张一",
            grade: "高一",
            class_name: "1班",
            from_course: null,
            to_course: "101",
          },
        ],
        warnings: [],
      })
      .mockResolvedValueOnce({
        action: "assign",
        dry_run: false,
        total_candidates: 1,
        affected: 1,
        inserted: 1,
        updated: 0,
        skipped: 0,
        items: [],
        warnings: [],
      });

    const onSuccess = vi.fn();
    render(
      <XbkBatchOpsModal
        open
        mode="selection"
        onCancel={vi.fn()}
        onSuccess={onSuccess}
        filters={{ year: "2026-2027", term: "上学期" }}
        initialStudentNos={["S1"]}
      />,
    );

    const execBtn = screen.getByRole("button", { name: "确认执行" });
    expect(execBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/目标课程代码/), {
      target: { value: "101" },
    });
    fireEvent.click(screen.getByRole("button", { name: /预演/ }));

    expect(await screen.findByText("预计变更 1")).toBeInTheDocument();
    expect(execBtn).toBeEnabled();

    fireEvent.click(execBtn);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
  });

  it("supports transfer and period clone previews", async () => {
    vi.mocked(xbkDataApi.clonePeriod).mockResolvedValueOnce({
      dry_run: true,
      students_copied: 10,
      students_overwritten: 0,
      students_skipped: 0,
      graduated_skipped: 3,
      courses_copied: 4,
      courses_overwritten: 0,
      courses_skipped: 0,
      warnings: [],
    });

    render(
      <XbkBatchOpsModal
        open
        mode="clone"
        onCancel={vi.fn()}
        onSuccess={vi.fn()}
        filters={{ year: "2026-2027", term: "上学期" }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /预演/ }));
    expect(await screen.findByText(/高三毕业跳过 3/)).toBeInTheDocument();
    expect(xbkDataApi.clonePeriod).toHaveBeenCalledWith(
      expect.objectContaining({
        source_year: "2026-2027",
        source_term: "上学期",
        target_year: "2026-2027",
        target_term: "下学期",
        promote_grade: false,
      }),
    );
  });

  it("clears student_nos in auto_assign mode and keeps confirm disabled when zero changes", async () => {
    vi.mocked(xbkDataApi.batchSelections).mockResolvedValueOnce({
      action: "auto_assign",
      dry_run: true,
      total_candidates: 2,
      affected: 0,
      inserted: 0,
      updated: 0,
      skipped: 2,
      items: [],
      warnings: [],
    });

    render(
      <XbkBatchOpsModal
        open
        mode="selection"
        onCancel={vi.fn()}
        onSuccess={vi.fn()}
        filters={{ year: "2026-2027", term: "上学期" }}
        initialStudentNos={["S1", "S2"]}
      />,
    );

    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    fireEvent.click(
      await screen.findByRole("option", { name: "未选学生自动分配余量课程" }),
    );
    fireEvent.click(screen.getByRole("button", { name: /预演/ }));

    expect(await screen.findByText("预计变更 0")).toBeInTheDocument();
    expect(xbkDataApi.batchSelections).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auto_assign",
        student_nos: [],
      }),
    );
    expect(screen.getByRole("button", { name: "确认执行" })).toBeDisabled();
  });

  it("resets risky selection action on reopen and renders clonePreview warnings", async () => {
    const view = render(
      <XbkBatchOpsModal
        open
        mode="selection"
        onCancel={vi.fn()}
        onSuccess={vi.fn()}
        filters={{ year: "2026-2027", term: "上学期", grade: "高一", class_name: "1班" }}
        initialStudentNos={["S1"]}
      />,
    );
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
    fireEvent.click(
      await screen.findByRole("option", { name: "未选学生自动分配余量课程" }),
    );
    expect(screen.queryByLabelText(/学号列表/)).not.toBeInTheDocument();

    view.rerender(
      <XbkBatchOpsModal
        open={false}
        mode="selection"
        onCancel={vi.fn()}
        onSuccess={vi.fn()}
        filters={{ year: "2026-2027", term: "上学期", grade: "高一", class_name: "1班" }}
        initialStudentNos={["S1"]}
      />,
    );
    view.rerender(
      <XbkBatchOpsModal
        open
        mode="selection"
        onCancel={vi.fn()}
        onSuccess={vi.fn()}
        filters={{ year: "2026-2027", term: "上学期", grade: "高一", class_name: "1班" }}
        initialStudentNos={["S1"]}
      />,
    );
    expect(screen.getByLabelText(/学号列表/)).toBeInTheDocument();

    vi.mocked(xbkDataApi.clonePeriod).mockResolvedValueOnce({
      dry_run: true,
      students_copied: 5,
      students_overwritten: 0,
      students_skipped: 0,
      graduated_skipped: 2,
      courses_copied: 2,
      courses_overwritten: 0,
      courses_skipped: 0,
      warnings: ["高三 2 名学生已按毕业跳过"],
    });
    view.rerender(
      <XbkBatchOpsModal
        open
        mode="clone"
        onCancel={vi.fn()}
        onSuccess={vi.fn()}
        filters={{ year: "2026-2027", term: "上学期", grade: "高一", class_name: "1班" }}
      />,
    );
    expect(screen.getByText(/不受年级\/班级筛选限制/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /预演/ }));
    expect(await screen.findByText("高三 2 名学生已按毕业跳过")).toBeInTheDocument();
  });
});
