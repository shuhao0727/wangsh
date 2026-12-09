import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { groupDiscussionApi, type GroupDiscussionMessage } from "@services/agents";
import { showMessage } from "@/lib/toast";
import GroupDiscussionPanel from "./GroupDiscussionPanel";
import { parseJoinLockHint } from "./groupDiscussionJoinLock";

vi.mock("@services/agents", () => ({ groupDiscussionApi: {
  getPublicConfig: vi.fn(),
  listGroups: vi.fn(),
  listMessages: vi.fn(),
  sendMessage: vi.fn(),
  join: vi.fn(),
  adminListClasses: vi.fn().mockResolvedValue({ success: true, message: "", data: [] }),
  adminListMembers: vi.fn().mockResolvedValue({ success: true, message: "", data: { items: [] } }),
} }));
vi.mock("@services", () => ({ config: { apiUrl: "/synthetic-api" }, userApi: {} }));
vi.mock("@/lib/toast", () => ({ showMessage: { error: vi.fn(), warning: vi.fn(), success: vi.fn() } }));

class TestEventSource extends EventTarget {
  static latest: TestEventSource;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  close = vi.fn();

  constructor(readonly url: string, readonly init?: EventSourceInit) {
    super();
    TestEventSource.latest = this;
  }
}

const listMessages = vi.mocked(groupDiscussionApi.listMessages);
const row = (id: number): GroupDiscussionMessage => ({
  id, session_id: 1, user_id: 9, user_display_name: "同组成员",
  content: `讨论消息 ${id}`, created_at: "2026-11-18T08:00:00Z",
});
const page = (items: GroupDiscussionMessage[], next_after_id: number) => ({
  success: true, message: "", data: { items, next_after_id },
});
const click = (name: string) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const deliver = (items: GroupDiscussionMessage[], next_after_id: number) => act(async () => {
  TestEventSource.latest.onmessage?.(new MessageEvent("message", { data: JSON.stringify({ items, next_after_id }) }));
});
const displayedMessages = () => screen.getAllByText(/^讨论消息 /).map(node => node.textContent);

beforeEach(async () => {
  vi.clearAllMocks();
  localStorage.setItem("gd_session_id:u:7", "1");
  localStorage.setItem("gd_group_no:u:7", "1");
  vi.stubGlobal("EventSource", TestEventSource);
  vi.mocked(groupDiscussionApi.getPublicConfig).mockResolvedValue({
    success: true, message: "", data: { enabled: true, join_lock_seconds: 180, rate_limit_seconds: 5 },
  });
  vi.mocked(groupDiscussionApi.listGroups).mockResolvedValue({ success: true, message: "", data: { items: [] } });
  await act(async () => {
    render(<TooltipProvider><GroupDiscussionPanel isAuthenticated isStudent isAdmin={false} userId={7} /></TooltipProvider>);
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("reopens a quiet group at the last SSE cursor and merges overlapping REST and stream messages", async () => {
  const rows = Array.from({ length: 235 }, (_, index) => row(30 + index * 2));
  listMessages.mockImplementation(async ({ afterId = 0, limit = 50 }) => {
    const items = rows.filter(message => message.id > afterId).slice(0, limit);
    return page(items, items.at(-1)?.id ?? afterId);
  });
  await click("小组讨论");
  await deliver([row(10), row(20)], 20);
  expect(displayedMessages()).toEqual(["讨论消息 10", "讨论消息 20"]);
  const firstStream = TestEventSource.latest;
  await click("关闭窗口");
  expect(firstStream.close).toHaveBeenCalledOnce();

  await click("小组讨论");
  expect(TestEventSource.latest.url).toContain("after_id=20");
  expect(TestEventSource.latest.url).not.toContain("token=");
  expect(TestEventSource.latest.init).toEqual({ withCredentials: true });
  expect(listMessages).not.toHaveBeenCalled();
  await click("刷新");
  expect(displayedMessages()).toHaveLength(237);
  expect(listMessages.mock.calls.map(([request]) => request.afterId)).toEqual([20, 428]);

  await deliver(rows.slice(0, 200), 428);
  await deliver([...rows.slice(200), row(500)], 500);
  expect(displayedMessages()).toEqual([row(10), row(20), ...rows, row(500)].map(message => message.content));
  await click("关闭窗口");
  await click("小组讨论");
  expect(TestEventSource.latest.url).toContain("after_id=500");
});

it("exits a removed group when the next fallback cursor page loses access", async () => {
  const items = Array.from({ length: 200 }, (_, index) => row(index + 1));
  listMessages.mockResolvedValueOnce(page(items, 200)).mockResolvedValueOnce({
    success: false, forbidden: true, message: "已移出", data: { items: [], next_after_id: 200 },
  });
  await click("小组讨论");
  await act(async () => { TestEventSource.latest.onerror?.(); });
  expect(listMessages.mock.calls.map(([request]) => request.afterId)).toEqual([0, 200]);
  expect(screen.queryByText("讨论消息 1")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "加入小组" })).toBeInTheDocument();
  expect(showMessage.warning).toHaveBeenCalledWith("你已不在该讨论组");
  expect(TestEventSource.latest.close).toHaveBeenCalledOnce();
});

it("backs off on a transient fallback failure, resets the delay after a read, and stops on 404", async () => {
  vi.useFakeTimers();
  const empty = { items: [], next_after_id: 0 };
  listMessages.mockResolvedValueOnce({ success: false, message: "暂时不可用", data: empty })
    .mockResolvedValueOnce(page([], 0))
    .mockResolvedValueOnce({ success: false, missing: true, message: "已删除", data: empty });
  await click("小组讨论");
  await act(async () => { TestEventSource.latest.onerror?.(); });
  expect(listMessages).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(5999); });
  expect(listMessages).toHaveBeenCalledTimes(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(listMessages).toHaveBeenCalledTimes(2);
  await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
  expect(listMessages).toHaveBeenCalledTimes(3);
  expect(showMessage.warning).toHaveBeenCalledWith("讨论组已被删除");
  expect(screen.getByRole("button", { name: "加入小组" })).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
  expect(listMessages).toHaveBeenCalledTimes(3);
});

it("ignores the old group's send response after changing groups", async () => {
  let finishSend!: (res: Awaited<ReturnType<typeof groupDiscussionApi.sendMessage>>) => void;
  vi.mocked(groupDiscussionApi.sendMessage).mockReturnValueOnce(new Promise(resolve => { finishSend = resolve; }));
  vi.mocked(groupDiscussionApi.listGroups).mockResolvedValue({ success: true, message: "", data: { items: [{
    session_id: 2, group_no: "2", session_date: "2026-11-18", class_name: "测试班", message_count: 0, member_count: 1,
  }] } });
  vi.mocked(groupDiscussionApi.join).mockResolvedValueOnce({ success: true, message: "", data: {
    session_id: 2, group_no: "2", session_date: "2026-11-18", class_name: "测试班", display_name: "学生", group_lock_seconds: 0,
  } });

  await click("小组讨论");
  fireEvent.change(screen.getByPlaceholderText("输入消息..."), { target: { value: "旧组私有消息" } });
  await click("发送");
  expect(groupDiscussionApi.sendMessage).toHaveBeenCalledWith({ sessionId: 1, content: "旧组私有消息" });
  await click("切换小组");
  await click("加入");
  fireEvent.change(screen.getByPlaceholderText("输入消息..."), { target: { value: "新组草稿" } });
  await act(async () => finishSend({ success: true, message: "", data: { ...row(100), content: "旧组私有消息", user_id: 7 } }));

  expect(screen.queryByText("旧组私有消息")).not.toBeInTheDocument();
  expect(screen.getByPlaceholderText("输入消息...")).toHaveValue("新组草稿");
});

it("parses combined, legacy, and wait-only join lock messages", () => {
  const now = 1_700_000_000_000;
  expect(parseJoinLockHint("组号已锁定为 3 组，切换小组需等待 300 秒（还剩 245 秒）", now)).toEqual({
    lockedGroupNo: "3",
    remainingSeconds: 245,
    expiresAt: now + 245_000,
    rawMessage: "组号已锁定为 3 组，切换小组需等待 300 秒（还剩 245 秒）",
  });
  expect(parseJoinLockHint("组号已锁定为 2，180 秒内不可更改", now)).toEqual({
    lockedGroupNo: "2",
    remainingSeconds: 180,
    expiresAt: now + 180_000,
    rawMessage: "组号已锁定为 2，180 秒内不可更改",
  });
  expect(parseJoinLockHint("切换小组需等待 300 秒（还剩 90 秒）", now, "1")).toEqual({
    lockedGroupNo: "1",
    remainingSeconds: 90,
    expiresAt: now + 90_000,
    rawMessage: "切换小组需等待 300 秒（还剩 90 秒）",
  });
});

it("deduplicates in-flight join clicks and disables switching to other groups during 429 cooldown", async () => {
  vi.useFakeTimers();
  let finishFirstJoin!: (res: Awaited<ReturnType<typeof groupDiscussionApi.join>>) => void;
  vi.mocked(groupDiscussionApi.listGroups).mockResolvedValue({
    success: true,
    message: "",
    data: {
      items: [
        { session_id: 1, group_no: "1", session_date: "2026-12-03", class_name: "高一1班", message_count: 2, member_count: 3 },
        { session_id: 2, group_no: "2", session_date: "2026-12-03", class_name: "高一1班", message_count: 1, member_count: 2 },
      ],
    },
  });
  vi.mocked(groupDiscussionApi.join)
    .mockReturnValueOnce(new Promise((resolve) => { finishFirstJoin = resolve; }))
    .mockResolvedValueOnce({
      success: true,
      message: "加入成功",
      data: {
        session_id: 1,
        group_no: "1",
        group_name: null,
        session_date: "2026-12-03",
        class_name: "高一1班",
        display_name: "学生",
        group_lock_seconds: 0,
      },
    });

  await click("小组讨论");
  await click("切换小组");

  const joinButtons = screen.getAllByRole("button", { name: "加入" });
  expect(joinButtons).toHaveLength(2);

  // 连续两次点击第 2 组“加入”，在途只发 1 次请求
  await act(async () => {
    fireEvent.click(joinButtons[1]);
    fireEvent.click(joinButtons[1]);
  });
  expect(groupDiscussionApi.join).toHaveBeenCalledTimes(1);
  expect(joinButtons[0]).toBeDisabled();
  expect(joinButtons[1]).toBeDisabled();

  // 后端返回 429 冷却提示
  await act(async () => {
    finishFirstJoin({
      success: false,
      message: "组号已锁定为 1 组，切换小组需等待 300 秒（还剩 120 秒）",
      data: {
        session_id: 0,
        session_date: "",
        class_name: "高一1班",
        group_no: "2",
        group_name: null,
        display_name: "",
        group_lock_seconds: 0,
      },
    });
  });

  // 顶部倒计时横幅生效；第 2 组按钮禁用且显示冷却倒计时，原第 1 组可“返回原组”
  expect(screen.getByText("组号已锁定为 1 组")).toBeInTheDocument();
  const cooldownBtn = screen.getByRole("button", { name: "冷却中(120s)" });
  expect(cooldownBtn).toBeDisabled();
  const returnOwnBtn = screen.getByRole("button", { name: "返回原组" });
  expect(returnOwnBtn).toBeEnabled();

  // 切到“新建小组”标签，提交按钮同样处于冷却禁用态
  await click("新建小组");
  const createCooldownBtn = screen.getByRole("button", { name: "冷却中 (120s)" });
  expect(createCooldownBtn).toBeDisabled();
  await act(async () => { fireEvent.click(createCooldownBtn); });
  expect(groupDiscussionApi.join).toHaveBeenCalledTimes(1);

  // 切回“加入小组”点击“返回原组”，可立即回到第 1 组
  await click("加入小组");
  await click("返回原组");
  expect(groupDiscussionApi.join).toHaveBeenCalledTimes(2);
  expect(groupDiscussionApi.join).toHaveBeenLastCalledWith({
    groupNo: "1",
    groupName: undefined,
    className: "高一1班",
  });

  // 再次点“切换小组”后，如果冷却已解除（模拟 120s 过期场景在未返回原组时也可解除）
  await click("切换小组");
  await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
  expect(screen.queryByText("组号已锁定为 1 组")).not.toBeInTheDocument();
});

it("hides admin member controls from students and renders them for admins", async () => {
  vi.mocked(groupDiscussionApi.listMessages).mockResolvedValue(page([], 0));

  await click("小组讨论");
  expect(screen.queryByRole("button", { name: "成员" })).not.toBeInTheDocument();
  expect(groupDiscussionApi.adminListMembers).not.toHaveBeenCalled();

  cleanup();
  localStorage.setItem("gd_session_id:u:1", "1");
  localStorage.setItem("gd_group_no:u:1", "1");
  await act(async () => {
    render(
      <TooltipProvider>
        <GroupDiscussionPanel isAuthenticated isStudent={false} isAdmin userId={1} />
      </TooltipProvider>,
    );
  });
  await click("小组讨论");
  expect(screen.getByRole("button", { name: "成员" })).toBeInTheDocument();
});

it("scopes localStorage by userId and ignores legacy global or other-user keys", async () => {
  cleanup();
  localStorage.clear();
  localStorage.setItem("gd_session_id", "99");
  localStorage.setItem("gd_group_no", "9");
  localStorage.setItem("gd_session_id:u:99", "88");
  localStorage.setItem("gd_group_no:u:99", "8");

  await act(async () => {
    render(
      <TooltipProvider>
        <GroupDiscussionPanel isAuthenticated isStudent isAdmin={false} userId={7} />
      </TooltipProvider>,
    );
  });
  await click("小组讨论");
  expect(screen.getByRole("button", { name: "加入小组" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "切换小组" })).not.toBeInTheDocument();
});

it("ignores Enter during IME composition in the discussion message input", async () => {
  vi.mocked(groupDiscussionApi.listMessages).mockResolvedValue(page([], 0));
  vi.mocked(groupDiscussionApi.sendMessage).mockResolvedValue({
    success: true,
    message: "",
    data: { ...row(101), content: "合成输入消息", user_id: 7 },
  });

  await click("小组讨论");
  const input = screen.getByPlaceholderText("输入消息...");
  fireEvent.change(input, { target: { value: "合成输入消息" } });
  await act(async () => {
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true }));
    fireEvent.keyDown(input, { key: "Process" });
  });
  expect(groupDiscussionApi.sendMessage).not.toHaveBeenCalled();

  await act(async () => {
    fireEvent.keyDown(input, { key: "Enter" });
  });
  expect(groupDiscussionApi.sendMessage).toHaveBeenCalledOnce();
  expect(groupDiscussionApi.sendMessage).toHaveBeenCalledWith({ sessionId: 1, content: "合成输入消息" });
});
