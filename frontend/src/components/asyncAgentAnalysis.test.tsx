import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { showMessage } from "@/lib/toast";
import { agentDataApi } from "@services/agents";
import TaskAnalysisListPanel from "@/pages/Admin/AgentData/components/TaskAnalysisListPanel";

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@services/agents", () => ({
  agentDataApi: {
    getHotAnalysis: vi.fn(),
    listHotAnalyses: vi.fn(),
    deleteHotAnalysis: vi.fn(),
  },
}));

vi.mock("@components/Admin", () => ({
  AdminTablePanel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/ui/data-table", () => ({
  DataTable: ({ table }: { table: any }) => {
    const rows = table.getRowModel().rows;
    const actionColumn = table.getAllColumns().find((column: any) => column.id === "actions");
    const actionCell = actionColumn?.columnDef.cell;
    return (
      <div data-testid="data-table">
        {rows.map((row: any) => (
          <div key={row.original.id}>
            <span>{row.original.title}</span>
            {typeof actionCell === "function" ? actionCell({ row }) : null}
          </div>
        ))}
      </div>
    );
  },
}));

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

describe("hot question analysis list panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("surfaces a list API business failure instead of presenting an empty list", async () => {
    vi.mocked(agentDataApi.listHotAnalyses).mockResolvedValue({
      success: false,
      message: "服务不可用",
      data: [],
    });

    render(
      <MemoryRouter>
        <TaskAnalysisListPanel />
      </MemoryRouter>,
    );

    await waitFor(() => expect(showMessage.error).toHaveBeenCalled());
    expect(screen.getByText(/分析记录加载失败/)).toBeInTheDocument();
  });

  it("reloads hot analyses after confirming deletion", async () => {
    const deletion = deferred<{ success: boolean; message: string; data: null }>();
    vi.mocked(agentDataApi.listHotAnalyses).mockResolvedValue({
      success: true,
      message: "ok",
      data: [{ id: 1, title: "Hot A", created_at: "2026-07-11", uncovered_count: 0 }],
    });
    vi.mocked(agentDataApi.deleteHotAnalysis).mockReturnValue(deletion.promise);

    render(
      <MemoryRouter>
        <TaskAnalysisListPanel />
      </MemoryRouter>,
    );

    await screen.findByText("Hot A");
    const actionButtons = screen.getByTestId("data-table").querySelectorAll("button");
    fireEvent.click(actionButtons[actionButtons.length - 1]);
    fireEvent.click(await screen.findByRole("button", { name: "删除" }));
    deletion.resolve({ success: true, message: "ok", data: null });

    await waitFor(() => expect(showMessage.success).toHaveBeenCalledWith("已删除"));
    expect(agentDataApi.listHotAnalyses).toHaveBeenCalledTimes(2);
  });
});
