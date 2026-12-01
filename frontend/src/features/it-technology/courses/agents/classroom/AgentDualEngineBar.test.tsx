import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@services/api";
import type { StreamCallbacks } from "@/pages/AIAgents/hooks/useStreamEngine";
import { AgentDualEngineBar } from "./AgentDualEngineBar";

const mockAuthState = vi.hoisted(() => ({
  value: {
    isLoading: false,
    isAuthenticated: false,
    user: null as { username?: string; full_name?: string } | null,
  },
}));

const streamMocks = vi.hoisted(() => ({
  startStream: vi.fn(),
  stopStream: vi.fn(),
  lastCallbacks: null as StreamCallbacks | null,
}));

vi.mock("@hooks/useAuth", () => ({
  useOptionalAuth: () => mockAuthState.value,
}));

vi.mock("@/pages/AIAgents/hooks/useStreamEngine", () => ({
  useStreamEngine: () => ({
    startStream: streamMocks.startStream,
    stopStream: streamMocks.stopStream,
    isStreaming: () => false,
  }),
}));

describe("AgentDualEngineBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.value = { isLoading: false, isAuthenticated: false, user: null };
    streamMocks.lastCallbacks = null;
    streamMocks.startStream.mockImplementation(
      async (opts: { callbacks: StreamCallbacks }) => {
        streamMocks.lastCallbacks = opts.callbacks;
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("访客态零请求且禁用「接入站内真模型」按钮", () => {
    const getSpy = vi.spyOn(api, "get");
    render(
      <AgentDualEngineBar
        lessonLabel="第 2 课"
        defaultPrompt="查周三第 4 节课"
        offlineAnswer="离线引擎输出：信息科技课"
      />,
    );

    expect(screen.getByRole("button", { name: /接入站内真模型/ })).toBeDisabled();
    expect(screen.getByText(/当前以访客模式运行纯本地离线引擎/)).toBeInTheDocument();
    expect(getSpy).not.toHaveBeenCalled();
  });

  it("已登录切 live 自动加载 /ai-agents/active，支持流式接收、主动停止不报红错及切回离线清空残留", async () => {
    mockAuthState.value = {
      isLoading: false,
      isAuthenticated: true,
      user: { username: "stu01", full_name: "林知夏" },
    };
    const getSpy = vi.spyOn(api, "get").mockResolvedValue({
      data: [
        { id: 10, name: "校园助教 DeepSeek", description: "通用" },
        { id: 11, name: "实验评审助手", description: "评审" },
      ],
    } as never);

    render(
      <AgentDualEngineBar
        lessonLabel="第 2 课"
        defaultPrompt="查周三第 4 节课"
        offlineAnswer="离线引擎输出：信息科技课"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /接入站内真模型/ }));
    await waitFor(() => expect(getSpy).toHaveBeenCalledWith("/ai-agents/active"));

    const select = await screen.findByLabelText("站内智能体：");
    expect(select).toHaveValue("10");
    expect(screen.getByText("离线引擎输出：信息科技课")).toBeInTheDocument();

    // 正常流式接收
    fireEvent.click(screen.getByRole("button", { name: /发往真模型对比/ }));
    await waitFor(() => expect(streamMocks.startStream).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: /停止生成/ })).toBeInTheDocument();

    act(() => {
      streamMocks.lastCallbacks?.onDelta("真模型正在分析...");
    });
    expect(screen.getByText("真模型正在分析...")).toBeInTheDocument();

    act(() => {
      streamMocks.lastCallbacks?.onEnd("真模型完整回复：周三第 4 节为信息科技。");
    });
    expect(screen.getByText("真模型完整回复：周三第 4 节为信息科技。")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // 再次发送并点击「停止生成」（模拟 useStreamEngine 回调 onError("已停止生成", partial)）
    streamMocks.stopStream.mockImplementation(() => {
      streamMocks.lastCallbacks?.onError("已停止生成", "已输出半句内容");
    });

    fireEvent.click(screen.getByRole("button", { name: /发往真模型对比/ }));
    await waitFor(() => expect(streamMocks.startStream).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole("button", { name: /停止生成/ }));
    expect(streamMocks.stopStream).toHaveBeenCalledWith("user_stop");
    expect(screen.getByText("已输出半句内容")).toBeInTheDocument();
    expect(screen.getByText("（已停止生成）")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // 切回离线清空旧答案/状态，再切回 live 保持清爽
    fireEvent.click(screen.getByRole("button", { name: "离线教学引擎" }));
    fireEvent.click(screen.getByRole("button", { name: /接入站内真模型/ }));
    expect(screen.queryByText("已输出半句内容")).not.toBeInTheDocument();
    expect(screen.getByText(/点击「发往真模型对比」/)).toBeInTheDocument();
  });

  it("后端流式异常展示红色错误，空列表与接口失败诚实降级，支持手动刷新列表", async () => {
    mockAuthState.value = {
      isLoading: false,
      isAuthenticated: true,
      user: { username: "teacher01" },
    };
    const getSpy = vi
      .spyOn(api, "get")
      .mockResolvedValueOnce({ data: [] } as never)
      .mockRejectedValueOnce(new Error("503"))
      .mockResolvedValueOnce({ data: [{ id: 21, name: "新上线助教" }] } as never)
      .mockResolvedValueOnce({
        data: [
          { id: 21, name: "新上线助教" },
          { id: 22, name: "备用推理模型" },
        ],
      } as never);

    render(
      <AgentDualEngineBar
        lessonLabel="第 5 课"
        defaultPrompt="暴雨怎么改签场地"
        offlineAnswer="离线输出：改签 B203"
      />,
    );

    // 1. 空列表降级
    fireEvent.click(screen.getByRole("button", { name: /接入站内真模型/ }));
    expect(await screen.findByText(/站内暂未启用可用的真模型智能体/)).toBeInTheDocument();

    // 2. 接口异常降级
    fireEvent.click(screen.getByRole("button", { name: /接入站内真模型/ }));
    expect(await screen.findByText(/暂未连接到站内智能体配置服务/)).toBeInTheDocument();

    // 3. 恢复后进入 live 并手动刷新列表
    fireEvent.click(screen.getByRole("button", { name: /接入站内真模型/ }));
    const select = await screen.findByLabelText("站内智能体：");
    expect(select).toHaveValue("21");

    fireEvent.click(screen.getByRole("button", { name: "刷新列表" }));
    await waitFor(() => expect(getSpy).toHaveBeenCalledTimes(4));
    expect(await screen.findByRole("option", { name: "备用推理模型" })).toBeInTheDocument();

    // 4. 后端真实异常展示红色错误 alert
    fireEvent.click(screen.getByRole("button", { name: /发往真模型对比/ }));
    await waitFor(() => expect(streamMocks.startStream).toHaveBeenCalledTimes(1));
    act(() => {
      streamMocks.lastCallbacks?.onError("上游模型网关超时");
    });
    expect(screen.getByRole("alert")).toHaveTextContent("上游模型网关超时");
  });

  it("defaultPrompt 随参数变化时保护用户手动编辑，切换新课时同步新默认词", async () => {
    mockAuthState.value = {
      isLoading: false,
      isAuthenticated: true,
      user: { username: "stu02" },
    };
    vi.spyOn(api, "get").mockResolvedValue({
      data: [{ id: 1, name: "助教一号" }],
    } as never);

    const { rerender } = render(
      <AgentDualEngineBar
        lessonLabel="第 3 课"
        defaultPrompt="默认提问 A"
        offlineAnswer="离线 A"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /接入站内真模型/ }));
    const input = await screen.findByLabelText("真模型对比提问词");
    expect(input).toHaveValue("默认提问 A");

    // 用户未手动编辑：defaultPrompt 更新应同步
    rerender(
      <AgentDualEngineBar
        lessonLabel="第 3 课"
        defaultPrompt="默认提问 B"
        offlineAnswer="离线 B"
      />,
    );
    expect(input).toHaveValue("默认提问 B");

    // 用户手动编辑后：同课内 defaultPrompt 变动不应冲掉输入
    fireEvent.change(input, { target: { value: "我自己改写的问题" } });
    expect(input).toHaveValue("我自己改写的问题");
    rerender(
      <AgentDualEngineBar
        lessonLabel="第 3 课"
        defaultPrompt="默认提问 C"
        offlineAnswer="离线 C"
      />,
    );
    expect(input).toHaveValue("我自己改写的问题");

    // 切换新课时：重置并同步新课默认提问
    rerender(
      <AgentDualEngineBar
        lessonLabel="第 4 课"
        defaultPrompt="第 4 课默认提问"
        offlineAnswer="离线 D"
      />,
    );
    expect(input).toHaveValue("第 4 课默认提问");
  });
});
