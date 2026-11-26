import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentDataApi } from "@services/znt/api";
import aiAgentsApi from "@services/znt/api/ai-agents-api";
import { showMessage } from "@/lib/toast";
import type { AIAgent } from "@services/znt/types";
import TaskAnalysisNewPage from "./TaskAnalysisNewPage";

function makeAgent(id: number, name: string): AIAgent {
  return {
    id,
    name,
    agent_name: name,
    agent_type: "general",
    description: "",
    status: true,
    is_active: true,
    is_deleted: false,
    created_at: "2026-11-20T08:00:00Z",
  };
}

function renderWizard(url = "/task-analysis/new?type=hot") {
  const router = createMemoryRouter(
    [{ path: "/task-analysis/new", element: <TaskAnalysisNewPage /> }],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe("TaskAnalysisNewPage", () => {
  beforeEach(() => {
    vi.spyOn(showMessage, "warning").mockImplementation(() => "");
    vi.spyOn(showMessage, "error").mockImplementation(() => "");
    vi.spyOn(showMessage, "success").mockImplementation(() => "");
    vi.spyOn(showMessage, "info").mockImplementation(() => "");

    vi.spyOn(aiAgentsApi, "getAgents").mockResolvedValue({
      success: true,
      message: "ok",
      data: {
        items: [makeAgent(1, "Python 助教"), makeAgent(2, "教研诊断智能体")],
        total: 2,
        page: 1,
        page_size: 20,
        total_pages: 1,
      },
    });

    vi.spyOn(agentDataApi, "listAnalysisPromptTemplates").mockResolvedValue({
      success: true,
      message: "ok",
      data: [
        {
          id: 10,
          analysis_type: "hot_questions",
          name: "标准课堂诊断",
          content: "请按任务单归类学生问题",
          is_default: true,
        },
      ],
    });

    vi.spyOn(agentDataApi, "analyzeHotQuestions").mockResolvedValue({
      success: true,
      message: "ok",
      data: [
        {
          bucket_start: "2026-11-22T02:00:00Z",
          question_count: 8,
          unique_students: 6,
          top_questions: [{ question: "for 循环怎么写", count: 4 }],
        },
        {
          bucket_start: "2026-11-24T02:15:00Z",
          question_count: 6,
          unique_students: 5,
          top_questions: [{ question: "奇偶数怎么判断", count: 3 }],
        },
      ],
    });

    vi.spyOn(agentDataApi, "analyzeStudentChains").mockResolvedValue({
      success: true,
      message: "ok",
      data: [
        {
          session_id: "s-1",
          last_at: "2026-11-24T02:15:00Z",
          turns: 4,
          messages: [
            { id: 1, message_type: "question", content: "什么是列表", created_at: "2026-11-24T02:00:00Z" },
            { id: 2, message_type: "question", content: "切片怎么用", created_at: "2026-11-24T02:05:00Z" },
          ],
        },
        {
          session_id: "s-2",
          last_at: "2026-11-24T02:20:00Z",
          turns: 3,
          messages: [
            { id: 3, message_type: "question", content: "append 和 extend 区别", created_at: "2026-11-24T02:10:00Z" },
          ],
        },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("completes the 4-step hot analysis wizard with step jump-back, live volume, and streaming progress", async () => {
    const streamSpy = vi
      .spyOn(agentDataApi, "saveHotQuestionAnalysisStream")
      .mockImplementation(async (_params, callbacks) => {
        callbacks?.onEvent?.("progress", { progress: 65, message: "正在归类学生问题..." });
        callbacks?.onEvent?.("partial_result", { result: { theme_count: 4 } });
        return new Promise(() => {
          // keep streaming state visible for assertion
        });
      });

    renderWizard("/task-analysis/new?type=hot");

    // 56px 顶栏、语义徽章与步骤胶囊
    expect(screen.getByRole("heading", { name: "新建热点问题分析" })).toBeVisible();
    expect(screen.getByText("热点")).toBeVisible();
    expect(screen.getByText("步骤 1 / 4")).toBeVisible();

    // 实时数据量预览
    expect(await screen.findByText(/所选时段共命中/)).toBeVisible();
    expect(screen.getByText("14")).toBeVisible();

    // 时间桶粒度分段按钮（h-9 统一控件）
    const fiveMinBtn = screen.getByRole("radio", { name: "5 分钟" });
    expect(fiveMinBtn).toHaveClass("h-9");
    fireEvent.click(fiveMinBtn);
    expect(fiveMinBtn).toHaveAttribute("aria-checked", "true");

    // 开始日期晚于结束日期时阻断并告警
    fireEvent.change(screen.getByLabelText("开始日期"), { target: { value: "2026-11-26" } });
    fireEvent.change(screen.getByLabelText("结束日期"), { target: { value: "2026-11-20" } });
    expect(screen.getByRole("alert")).toHaveTextContent("开始日期不能晚于结束日期");
    fireEvent.click(screen.getByRole("button", { name: /下一步/ }));
    expect(screen.getByText("步骤 1 / 4")).toBeVisible();

    // 恢复合法日期并进入第 2 步
    fireEvent.change(screen.getByLabelText("开始日期"), { target: { value: "2026-11-20" } });
    fireEvent.change(screen.getByLabelText("结束日期"), { target: { value: "2026-11-25" } });
    fireEvent.click(screen.getByRole("button", { name: /下一步/ }));
    expect(screen.getByText("步骤 2 / 4")).toBeVisible();

    // 第 2 步任务单必填校验
    fireEvent.click(screen.getByRole("button", { name: /下一步/ }));
    expect(showMessage.warning).toHaveBeenCalledWith("请输入任务单内容");
    expect(screen.getByText("步骤 2 / 4")).toBeVisible();

    // 填写任务单并管理教师提问标记
    fireEvent.change(screen.getByLabelText("任务单内容"), {
      target: { value: "循环结构任务单\n1. 用 for 循环求 1-100 的和" },
    });
    fireEvent.click(screen.getByRole("button", { name: /添加提问节点/ }));
    fireEvent.change(screen.getByLabelText("第 1 条提问时间"), { target: { value: "09:15" } });
    fireEvent.change(screen.getByLabelText("第 1 条提问内容"), { target: { value: "循环变量如何更新？" } });

    // 进度轨已完成步骤支持点击回跳，未开始步骤禁用
    const step3NavBtn = screen.getByRole("button", { name: /LLM 配置/ });
    expect(step3NavBtn).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /数据源/ }));
    expect(screen.getByText("步骤 1 / 4")).toBeVisible();

    // 前进到第 3 步
    fireEvent.click(screen.getByRole("button", { name: /下一步/ }));
    fireEvent.click(screen.getByRole("button", { name: /下一步/ }));
    expect(screen.getByText("步骤 3 / 4")).toBeVisible();

    // 展开自定义提示词并另存为模板
    const createTplSpy = vi.spyOn(agentDataApi, "createAnalysisPromptTemplate").mockResolvedValue({
      success: true,
      message: "ok",
      data: { id: 22 },
    });
    fireEvent.click(screen.getByRole("button", { name: /展开自定义提示词/ }));
    fireEvent.click(screen.getByRole("button", { name: "保存为模板" }));
    fireEvent.change(screen.getByLabelText("新模板名称"), { target: { value: "高一循环模板" } });
    fireEvent.click(screen.getByRole("button", { name: /确认保存/ }));
    await waitFor(() => {
      expect(createTplSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          analysis_type: "hot_questions",
          name: "高一循环模板",
        }),
      );
    });

    // 进入第 4 步并核对结构化摘要
    fireEvent.click(screen.getByRole("button", { name: /下一步/ }));
    expect(screen.getByText("步骤 4 / 4")).toBeVisible();
    expect(screen.getByText("1. 数据源范围")).toBeVisible();
    expect(screen.getByText("2. 教学设计")).toBeVisible();
    expect(screen.getByText("3. LLM 分析配置")).toBeVisible();
    expect(screen.getByText("5 分钟")).toBeVisible();
    expect(screen.getByText("1 个节点")).toBeVisible();

    // 发起流式分析并展示进度面板
    fireEvent.click(screen.getByRole("button", { name: /开始热点分析/ }));
    expect(await screen.findByText("正在分析课程热点问题")).toBeVisible();
    expect(screen.getByText("执行中 65%")).toBeVisible();
    expect(screen.getByText("正在归类学生问题...")).toBeVisible();
    expect(screen.getByText("已生成 4 个热点主题")).toBeVisible();
    expect(streamSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        agent_id: 1,
        bucket_seconds: 300,
        task_sheet: "循环结构任务单\n1. 用 for 循环求 1-100 的和",
      }),
      expect.any(Object),
      expect.any(AbortSignal),
    );
  });

  it("supports chains mode with optional task sheet, session volume preview, and submit error recovery", async () => {
    vi.spyOn(agentDataApi, "saveStudentChainAnalysisStream").mockResolvedValue({
      success: false,
      message: "分析智能体鉴权失败",
      data: null,
    });

    renderWizard("/task-analysis/new?type=chains");

    expect(screen.getByRole("heading", { name: "新建学生问题链分析" })).toBeVisible();
    expect(screen.getByText("问题链")).toBeVisible();
    expect(screen.queryByRole("radiogroup", { name: "时间桶粒度" })).not.toBeInTheDocument();
    expect(await screen.findByText(/个学生会话/)).toBeVisible();

    // 步骤 1 -> 步骤 2 -> 步骤 3（任务单可选）-> 步骤 4
    fireEvent.click(screen.getByRole("button", { name: /下一步/ }));
    expect(screen.getByText("步骤 2 / 4")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /下一步/ }));
    expect(screen.getByText("步骤 3 / 4")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /下一步/ }));
    expect(screen.getByText("步骤 4 / 4")).toBeVisible();

    // 提交失败时展示清晰错误横幅并保留在确认页
    fireEvent.click(screen.getByRole("button", { name: /开始问题链分析/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("分析智能体鉴权失败");
    expect(screen.getByText("步骤 4 / 4")).toBeVisible();
  });

  it("displays an actionable error banner and recovers when loading agents fails", async () => {
    const getAgentsSpy = vi
      .spyOn(aiAgentsApi, "getAgents")
      .mockRejectedValueOnce(new Error("网络连接超时"))
      .mockResolvedValueOnce({
        success: true,
        message: "ok",
        data: {
          items: [makeAgent(7, "信息科技助教")],
          total: 1,
          page: 1,
          page_size: 20,
          total_pages: 1,
        },
      });

    renderWizard("/task-analysis/new?type=hot");

    expect(await screen.findByRole("alert")).toHaveTextContent("智能体列表加载失败：网络连接超时");
    fireEvent.click(screen.getByRole("button", { name: /重新加载/ }));

    await waitFor(() => {
      expect(getAgentsSpy).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });
});
