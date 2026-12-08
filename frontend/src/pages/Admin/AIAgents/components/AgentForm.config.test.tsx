import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AIAgent } from "@services/agents";
import AgentForm from "./AgentForm";

const mock = vi.hoisted(() => ({
  revealApiKey: vi.fn(),
  testAgent: vi.fn(),
  discoverModelsByAgentId: vi.fn(),
  discoverModels: vi.fn(),
}));
vi.mock("@services/agents", () => ({ aiAgentsApi: mock }));
vi.mock("@/lib/toast", () => ({
  showMessage: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const baseAgent: AIAgent = {
  id: 12,
  name: "测试助教",
  agent_type: "general",
  model_name: "deepseek-chat",
  description: "旧描述",
  system_prompt: "旧提示词",
  api_endpoint: "https://api.deepseek.com/v1",
  has_api_key: true,
  api_key_last4: "9999",
  is_active: true,
  visibility: "student",
  is_deleted: false,
  created_at: "2026-11-05T00:00:00Z",
};

beforeEach(() => {
  mock.revealApiKey.mockReset();
  mock.testAgent.mockReset();
  mock.discoverModels.mockReset();
  mock.discoverModelsByAgentId.mockReset();
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

describe("AgentForm visibility, key reveal guard, and optional field clearing", () => {
  it("hides reveal button when canRevealApiKey is false and keeps api_key clean when super_admin reveals", async () => {
    const { rerender } = render(
      <AgentForm visible editingAgent={baseAgent} canRevealApiKey={false} onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.queryByRole("button", { name: "查看" })).toBeNull();

    mock.revealApiKey.mockResolvedValue({ success: true, data: "sk-plaintext-secret" });
    rerender(
      <AgentForm visible editingAgent={baseAgent} canRevealApiKey onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "查看" }));
    fireEvent.change(await screen.findByLabelText("管理员密码"), { target: { value: "admin-pass" } });
    fireEvent.click(screen.getByRole("button", { name: "确认" }));

    expect(await screen.findByText("sk-plaintext-secret")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    const apiKeyInput = screen.getByLabelText("API 密钥") as HTMLInputElement;
    expect(apiKeyInput.value).toBe("");
  });

  it("submits explicit null when clearing description, model_name, system_prompt, plus clear_api_key and visibility", async () => {
    const onSubmit = vi.fn();
    render(
      <AgentForm visible editingAgent={baseAgent} canRevealApiKey onSubmit={onSubmit} onCancel={vi.fn()} />,
    );

    fireEvent.change(screen.getByPlaceholderText(/简要说明智能体的用途/), { target: { value: "" } });
    fireEvent.change(screen.getByPlaceholderText(/测试连接或点击「刷新模型」/), { target: { value: "" } });
    fireEvent.change(screen.getByPlaceholderText(/设置智能体的角色和行为约束/), { target: { value: "" } });
    fireEvent.click(screen.getByLabelText("清除已保存密钥"));

    const visibilityTrigger = screen.getByRole("combobox", { name: "可见范围" });
    fireEvent.click(visibilityTrigger);
    fireEvent.click(await screen.findByRole("option", { name: "仅后台复用" }));

    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        description: null,
        model_name: null,
        system_prompt: null,
        clear_api_key: true,
        visibility: "backend_only",
      }),
    );
  });
});
