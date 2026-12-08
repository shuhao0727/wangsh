import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import dayjs from "dayjs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PrivacyConsentPanel from "./PrivacyConsentPanel";
import { privacyApi } from "@services/privacy";
import { showMessage } from "@/lib/toast";

vi.mock("@/lib/toast", () => ({
  showMessage: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@services/privacy", () => ({
  privacyApi: {
    list: vi.fn(),
    update: vi.fn(),
    withdraw: vi.fn(),
  },
}));

const initial = [
  { consent_type: "AI_USAGE", consented: null, consented_at: null, updated_at: null },
  {
    consent_type: "DATA_ANALYSIS",
    consented: true,
    consented_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T02:30:00Z",
  },
];

describe("PrivacyConsentPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(privacyApi.list).mockResolvedValue(initial as never);
    vi.mocked(privacyApi.update).mockResolvedValue({
      consent_type: "AI_USAGE",
      consented: true,
      consented_at: "2026-01-02T00:00:00Z",
      updated_at: "2026-01-02T00:00:00Z",
    } as never);
    vi.mocked(privacyApi.withdraw).mockResolvedValue({
      consent_type: "DATA_ANALYSIS",
      consented: false,
      consented_at: "2026-01-03T04:15:00Z",
      updated_at: "2026-01-03T04:15:00Z",
    } as never);
  });

  it("renders structured skeleton rows while loading", () => {
    vi.mocked(privacyApi.list).mockReturnValueOnce(new Promise(() => undefined) as never);
    render(<PrivacyConsentPanel />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveAttribute("aria-label", "正在加载同意状态");
  });

  it("loads consent states and records a grant", async () => {
    render(<PrivacyConsentPanel />);
    expect(await screen.findByText("AI 对话与智能体服务")).toBeInTheDocument();
    expect(screen.getByText(/当前：未记录/)).toBeInTheDocument();
    const checkbox = screen.getAllByRole("checkbox")[0];
    fireEvent.click(checkbox);
    await waitFor(() => expect((checkbox as HTMLInputElement).checked).toBe(true));
    const buttons = screen.getAllByRole("button", { name: "保存" });
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(privacyApi.update).toHaveBeenCalledWith("AI_USAGE", true));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("displays audit timestamps for consented items and empty notice for unrecorded items", async () => {
    render(<PrivacyConsentPanel />);
    expect(await screen.findByText("学习数据分析")).toBeInTheDocument();
    expect(screen.getByText("当前：已同意")).toBeInTheDocument();
    expect(screen.getByText("尚未产生操作记录")).toBeInTheDocument();

    const expectedConsentedAt = dayjs("2026-01-01T00:00:00Z").format("YYYY-MM-DD HH:mm");
    const expectedUpdatedAt = dayjs("2026-01-01T02:30:00Z").format("YYYY-MM-DD HH:mm");
    expect(screen.getByText(expectedConsentedAt)).toBeInTheDocument();
    expect(screen.getByText(expectedUpdatedAt)).toBeInTheDocument();
    expect(screen.getByText(/授权时间：/)).toBeInTheDocument();
    expect(screen.getByText(/最近更新：/)).toBeInTheDocument();
  });

  it("opens confirmation dialog when withdrawing a consented item and calls withdraw after confirm", async () => {
    render(<PrivacyConsentPanel />);
    expect(await screen.findByText("学习数据分析")).toBeInTheDocument();

    const dataCheckbox = screen.getAllByRole("checkbox")[1] as HTMLInputElement;
    expect(dataCheckbox.checked).toBe(true);
    fireEvent.click(dataCheckbox);
    await waitFor(() => expect(dataCheckbox.checked).toBe(false));

    const saveButtons = screen.getAllByRole("button", { name: "保存" });
    fireEvent.click(saveButtons[1]);

    expect(privacyApi.withdraw).not.toHaveBeenCalled();
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("确认撤回该项数据授权？")).toBeInTheDocument();
    expect(
      screen.getByText(/撤回仅停止后续对应数据处理，不会删除已有历史记录/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(privacyApi.withdraw).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: "保存" })[1]);
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "确认撤回" }));

    await waitFor(() => expect(privacyApi.withdraw).toHaveBeenCalledWith("DATA_ANALYSIS"));
    expect(await screen.findByText("当前：已撤回")).toBeInTheDocument();
    const expectedWithdrawAt = dayjs("2026-01-03T04:15:00Z").format("YYYY-MM-DD HH:mm");
    expect(screen.getAllByText(expectedWithdrawAt).length).toBeGreaterThanOrEqual(1);
  });

  it("shows a retry state when loading fails", async () => {
    vi.mocked(privacyApi.list).mockRejectedValueOnce(new Error("offline"));
    render(<PrivacyConsentPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/同意状态加载失败/);
    expect(screen.getByRole("button", { name: "重试" })).toBeInTheDocument();
  });

  it("highlights dirty rows with pending indicators and enables save button only when changed", async () => {
    render(<PrivacyConsentPanel />);
    expect(await screen.findByText("学习数据分析")).toBeInTheDocument();

    const rows = screen.getAllByRole("listitem");
    const checkboxes = screen.getAllByRole("checkbox");
    const saveButtons = screen.getAllByRole("button", { name: "保存" });

    expect(rows[0]).toHaveAttribute("data-dirty", "false");
    expect(rows[1]).toHaveAttribute("data-dirty", "false");
    expect(saveButtons[1]).toBeDisabled();
    expect(screen.queryByText("待保存")).not.toBeInTheDocument();
    expect(screen.queryByText("待保存 · 拟撤回")).not.toBeInTheDocument();

    fireEvent.click(checkboxes[0]);
    expect(rows[0]).toHaveAttribute("data-dirty", "true");
    expect(screen.getByText("待保存")).toBeInTheDocument();
    expect(saveButtons[0]).toBeEnabled();

    fireEvent.click(checkboxes[1]);
    expect(rows[1]).toHaveAttribute("data-dirty", "true");
    expect(screen.getByText("待保存 · 拟撤回")).toBeInTheDocument();
    expect(saveButtons[1]).toBeEnabled();

    fireEvent.click(checkboxes[1]);
    expect(rows[1]).toHaveAttribute("data-dirty", "false");
    expect(screen.queryByText("待保存 · 拟撤回")).not.toBeInTheDocument();
    expect(saveButtons[1]).toBeDisabled();
  });

  it("renders a dismissible alert banner when saving fails and an empty state when no items exist", async () => {
    vi.mocked(privacyApi.update).mockRejectedValueOnce(new Error("save failed"));
    const { unmount } = render(<PrivacyConsentPanel />);
    expect(await screen.findByText("AI 对话与智能体服务")).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "保存" })[0]);

    expect(await screen.findByRole("alert")).toHaveTextContent(/同意状态保存失败/);
    expect(showMessage.success).not.toHaveBeenCalled();
    expect(screen.getByText(/当前：未记录/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());

    unmount();

    vi.mocked(privacyApi.list).mockResolvedValueOnce([] as never);
    render(<PrivacyConsentPanel />);
    expect(await screen.findByText("暂无可配置的授权项")).toBeInTheDocument();
  });

  it("shows error alert and keeps consented state when withdraw fails", async () => {
    vi.mocked(privacyApi.withdraw).mockRejectedValueOnce(new Error("withdraw failed"));
    render(<PrivacyConsentPanel />);
    expect(await screen.findByText("学习数据分析")).toBeInTheDocument();

    const dataCheckbox = screen.getAllByRole("checkbox")[1] as HTMLInputElement;
    fireEvent.click(dataCheckbox);
    fireEvent.click(screen.getAllByRole("button", { name: "保存" })[1]);

    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "确认撤回" }));

    await waitFor(() => expect(privacyApi.withdraw).toHaveBeenCalledWith("DATA_ANALYSIS"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/同意状态保存失败/);
    expect(showMessage.success).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByText("当前：已同意")).toBeInTheDocument();
    expect(screen.queryByText("当前：已撤回")).not.toBeInTheDocument();
  });
});
