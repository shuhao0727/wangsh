import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EditorPage, { parseKnowledgePoints } from "@pages/Admin/Assessment/EditorPage";

const { getAgentsMock, createConfigMock, showErrorMock, showSuccessMock } = vi.hoisted(() => ({
  getAgentsMock: vi.fn(),
  createConfigMock: vi.fn(),
  showErrorMock: vi.fn(),
  showSuccessMock: vi.fn(),
}));

vi.mock("@services/agents", () => ({
  aiAgentsApi: {
    getAgents: getAgentsMock,
  },
}));

vi.mock("@services/assessment", () => ({
  assessmentConfigApi: {
    create: createConfigMock,
  },
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    error: showErrorMock,
    success: showSuccessMock,
  },
}));

function renderEditor(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/admin/assessment/editor/new" element={<EditorPage />} />
        <Route path="/admin/assessment/editor/:id" element={<EditorPage />} />
        <Route path="/admin/assessment/:id/questions" element={<div data-testid="questions-target">questions-page</div>} />
        <Route path="/admin/assessment" element={<div data-testid="list-target">list-page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AdminAssessmentEditorPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAgentsMock.mockResolvedValue({
      success: true,
      data: {
        items: [
          { id: 11, name: "Python 循环教学助教" },
          { id: 12, name: "算法诊断助手" },
        ],
      },
    });
    createConfigMock.mockResolvedValue({ id: 88 });
  });

  it("deduplicates and parses Chinese/English separators in knowledge points", () => {
    expect(parseKnowledgePoints("for循环、while循环, for循环  递归，边界条件")).toEqual([
      "for循环",
      "while循环",
      "递归",
      "边界条件",
    ]);
    expect(parseKnowledgePoints("   ")).toEqual([]);
  });

  it("renders knowledge point preview badges as the teacher types", async () => {
    renderEditor("/admin/assessment/editor/new");
    await waitFor(() => expect(getAgentsMock).toHaveBeenCalledTimes(1));

    const kpInput = screen.getByPlaceholderText("如：for循环、while循环、循环终止条件");
    fireEvent.change(kpInput, { target: { value: "二分查找、边界条件，二分查找" } });

    expect(screen.getByText("已识别 2 项")).toBeInTheDocument();
    expect(screen.getByLabelText("已识别知识点预览")).toHaveTextContent("二分查找");
    expect(screen.getByLabelText("已识别知识点预览")).toHaveTextContent("边界条件");
  });

  it("shows retry alert when agent loading fails and recovers on click", async () => {
    getAgentsMock
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({
        success: true,
        data: { items: [{ id: 11, name: "Python 循环教学助教" }] },
      });

    renderEditor("/admin/assessment/editor/new");
    expect(await screen.findByRole("alert")).toHaveTextContent("智能体列表加载失败");

    fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(getAgentsMock).toHaveBeenCalledTimes(2);
  });

  it("redirects edit route /:id directly to questions management", async () => {
    renderEditor("/admin/assessment/editor/42");
    expect(await screen.findByTestId("questions-target")).toBeInTheDocument();
    expect(getAgentsMock).not.toHaveBeenCalled();
  });

  it("navigates back to assessment list on cancel", async () => {
    renderEditor("/admin/assessment/editor/new");
    await waitFor(() => expect(getAgentsMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(await screen.findByTestId("list-target")).toBeInTheDocument();
  });
});