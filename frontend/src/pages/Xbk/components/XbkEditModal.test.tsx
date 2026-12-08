import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { XbkEditModal } from "./XbkEditModal";
import { xbkDataApi } from "@services";
import { showMessage } from "@/lib/toast";

vi.mock("@services", () => ({
  xbkDataApi: {
    createStudent: vi.fn(),
    updateStudent: vi.fn(),
    createCourse: vi.fn(),
    updateCourse: vi.fn(),
    upsertSelectionByStudent: vi.fn(),
    updateSelection: vi.fn(),
  },
}));
vi.mock("@/lib/toast", () => ({
  showMessage: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const meta = { years: [], terms: ["上学期", "下学期"], classes: [] };

const setup = (overrides: Record<string, unknown> = {}) => {
  const props = {
    open: true,
    onCancel: vi.fn(),
    onSuccess: vi.fn(),
    kind: "students" as const,
    mode: "edit" as const,
    targetId: 7,
    initialValues: {
      year: "2026-2027",
      term: "上学期",
      grade: "高三",
      class_name: "1班",
      student_no: "S001",
      name: "张同学",
    },
    meta,
    filters: {},
    ...overrides,
  };
  const view = render(<XbkEditModal {...props} />);
  return { ...view, props };
};

const selectGrade = async (name: string) => {
  fireEvent.keyDown(screen.getAllByRole("combobox")[1], { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name }));
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(xbkDataApi.updateStudent).mockResolvedValue({} as never);
  vi.mocked(xbkDataApi.createStudent).mockResolvedValue({} as never);
  vi.mocked(xbkDataApi.createCourse).mockResolvedValue({} as never);
  vi.mocked(xbkDataApi.updateCourse).mockResolvedValue({} as never);
  vi.mocked(xbkDataApi.upsertSelectionByStudent).mockResolvedValue({} as never);
  vi.mocked(xbkDataApi.updateSelection).mockResolvedValue({} as never);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("XBK edit modal grade enum", () => {
  it("offers 高三 and saves a 高三 record", async () => {
    const user = userEvent.setup();
    const { props } = setup();
    expect(screen.getAllByRole("combobox")[1]).toHaveTextContent("高三");
    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(xbkDataApi.updateStudent).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ grade: "高三" }),
      ),
    );
    expect(props.onSuccess).toHaveBeenCalledOnce();
  });

  it("keeps an enum-outside legacy grade editable and saves it unchanged", async () => {
    const user = userEvent.setup();
    const { props } = setup({
      initialValues: {
        year: "2026-2027",
        term: "上学期",
        grade: "中一",
        class_name: "1班",
        student_no: "S002",
        name: "李同学",
      },
    });
    // 历史值仍作为下拉选项展示，避免打开即以空值呈现、保存时被清掉
    expect(screen.getAllByRole("combobox")[1]).toHaveTextContent(
      "中一（历史值）",
    );
    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(xbkDataApi.updateStudent).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ grade: "中一" }),
      ),
    );
    expect(showMessage.error).not.toHaveBeenCalled();
    expect(props.onSuccess).toHaveBeenCalledOnce();
  });

  it("allows replacing a legacy grade with a standard one", async () => {
    const user = userEvent.setup();
    setup({
      initialValues: {
        year: "2026-2027",
        term: "上学期",
        grade: "中一",
        class_name: "1班",
        student_no: "S003",
        name: "王同学",
      },
    });
    await selectGrade("高二");
    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(xbkDataApi.updateStudent).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ grade: "高二" }),
      ),
    );
  });

  it("clears grade to null on edit, rejects reserved course codes, and always uses upsertSelectionByStudent for selections", async () => {
    const user = userEvent.setup();
    setup();
    await selectGrade("不设置");
    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(xbkDataApi.updateStudent).toHaveBeenCalledWith(
        7,
        expect.objectContaining({ grade: null }),
      ),
    );

    cleanup();
    setup({
      kind: "courses",
      mode: "create",
      targetId: null,
      initialValues: { year: "2026-2027", term: "上学期", quota: 5 },
    });
    await user.type(screen.getByLabelText("课程代码"), "未选");
    await user.type(screen.getByLabelText("课程名称"), "测试课");
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(
      await screen.findByText("课程代码不能使用系统保留字（未选、休学、免修）"),
    ).toBeInTheDocument();
    expect(xbkDataApi.createCourse).not.toHaveBeenCalled();

    cleanup();
    vi.mocked(xbkDataApi.upsertSelectionByStudent).mockRejectedValueOnce({
      response: { data: { detail: "名额已满" } },
    });
    setup({
      kind: "selections",
      mode: "edit",
      targetId: 99,
      initialValues: {
        year: "2026-2027",
        term: "上学期",
        student_no: "S009",
        name: "陈同学",
        course_code: "101",
      },
    });
    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(xbkDataApi.upsertSelectionByStudent).toHaveBeenCalledWith({
        year: "2026-2027",
        term: "上学期",
        student_no: "S009",
        course_code: "101",
      }),
    );
    expect(xbkDataApi.updateSelection).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent("名额已满");
  });

  it("preserves universal grade=null when editing a course under an active grade filter and locks selection identity", async () => {
    const user = userEvent.setup();
    setup({
      kind: "courses",
      mode: "edit",
      targetId: 104,
      filters: { year: "2026-2027", term: "上学期", grade: "高一" },
      initialValues: {
        year: "2026-2027",
        term: "上学期",
        grade: null,
        course_code: "104",
        course_name: "数字媒体与排版设计",
        teacher: "赵老师",
        quota: 4,
        location: "美术教室305",
      },
    });
    expect(screen.getAllByRole("combobox")[1]).toHaveTextContent("不设置");
    await user.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() =>
      expect(xbkDataApi.updateCourse).toHaveBeenCalledWith(
        104,
        expect.objectContaining({ grade: null, course_code: "104" }),
      ),
    );

    cleanup();
    setup({
      kind: "selections",
      mode: "edit",
      targetId: 99,
      initialValues: {
        year: "2026-2027",
        term: "上学期",
        grade: "高一",
        class_name: "1班",
        student_no: "S009",
        name: "陈同学",
        course_code: "101",
      },
    });
    expect(screen.queryByRole("textbox", { name: "姓名" })).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("S009")).toBeDisabled();
    expect(screen.getByText("高一 · 1班 · 陈同学")).toBeInTheDocument();
  });
});
