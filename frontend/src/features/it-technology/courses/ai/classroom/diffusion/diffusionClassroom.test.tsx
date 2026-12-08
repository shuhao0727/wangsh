import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AILearningPage from "../../LearningPage";
import { DenoiseFilmstripSvg } from "./DiffusionCanvas";
import {
  applyForwardNoise,
  buildDiffusionSandboxScript,
  computeAlphaBar,
  computeGridPsnr,
  DIFFUSION_QUIZ_QUESTIONS,
  getPromptTemplateGrid,
  makeSeededNoiseGrid,
  simulateReverseDiffusion,
} from "./diffusionEngine";

vi.mock("@hooks/useAuth", () => ({
  useOptionalAuth: () => ({ isLoading: false, isAuthenticated: false }),
}));

vi.mock("@/lib/toast", () => ({
  showMessage: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

describe("第 4 课《扩散模型 Diffusion》引擎与五步课堂", () => {
  it("前向加噪随时间步增大而降低 PSNR，反向 15 步清晰度显著击败 3 步，过高 CFG 触发过曝", () => {
    const clean = getPromptTemplateGrid("sun_mountain");
    const noise = makeSeededNoiseGrid(42);
    const lowNoisy = applyForwardNoise(clean, noise, computeAlphaBar(2, 20, "linear"));
    const highNoisy = applyForwardNoise(clean, noise, computeAlphaBar(18, 20, "linear"));
    expect(computeGridPsnr(clean, lowNoisy).psnr).toBeGreaterThan(
      computeGridPsnr(clean, highNoisy).psnr,
    );

    const step3 = simulateReverseDiffusion({
      promptId: "sailboat",
      seed: 42,
      steps: 3,
      cfgScale: 7.5,
      schedule: "cosine",
    });
    const step16 = simulateReverseDiffusion({
      promptId: "sailboat",
      seed: 42,
      steps: 16,
      cfgScale: 7.5,
      schedule: "cosine",
    });
    expect(step3.diagnosis).toBe("understep_noisy");
    expect(step16.diagnosis).toBe("clean_sharp");
    expect(step16.finalFrame.psnr).toBeGreaterThanOrEqual(22);
    expect(step16.finalFrame.psnr).toBeGreaterThan(step3.finalFrame.psnr + 6);

    const overCfg = simulateReverseDiffusion({
      promptId: "sun_mountain",
      seed: 11,
      steps: 16,
      cfgScale: 16,
      schedule: "cosine",
    });
    expect(overCfg.diagnosis).toBe("cfg_oversaturated");
    expect(overCfg.finalFrame.overSaturated).toBe(true);
  });

  it("微检验题库包含 5 道 4 选项题目且键位全覆盖", () => {
    expect(DIFFUSION_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of DIFFUSION_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(new Set(DIFFUSION_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("通过 /it-technology/ai?lesson=diffusion 走通全 5 步课堂", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=diffusion"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(
        "文生图模型不是一笔一笔画出来的，而是从一团纯雪花噪点逐步去噪「雕」出来的——步数太少和 CFG 引导太强分别会让画面出什么问题？",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/满屏雪花，怎么一步一步/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /带着疑问进入 ② 小组探究/ }));
    expect(screen.getByText(/混合输入 x_t/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /总结规律进 ③ 理论讲解/ }));
    expect(screen.getByText(/不会画画怎么办/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究$/ }));
    fireEvent.click(screen.getByRole("button", { name: /B\. 文生图参数与胶片实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存实验台账/ }));
    fireEvent.click(screen.getByRole("button", { name: /换 Seed/ }));
    fireEvent.click(screen.getByRole("button", { name: /保存实验台账/ }));
    expect(screen.getByLabelText("基准实验 A")).toBeInTheDocument();
    expect(screen.getByLabelText("对比实验 B")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /C\. 真 Python 代码接管/ }));
    expect(screen.getByText(/手写 DDPM 前向加噪混合 add_noise/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /回填实测数据框架/ }));
    expect(screen.getAllByDisplayValue(/【实测数据】/).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByDisplayValue(/【我们的结论】：/).length).toBeGreaterThanOrEqual(3);
  });

  it("不同 Seed 具备可辨识图像差异、3 步胶片自适应列数、沙箱双重序列化与状态实时解绑", async () => {
    const s11 = simulateReverseDiffusion({
      promptId: "sun_mountain",
      seed: 11,
      steps: 16,
      cfgScale: 7.5,
      schedule: "cosine",
    });
    const s2025 = simulateReverseDiffusion({
      promptId: "sun_mountain",
      seed: 2025,
      steps: 16,
      cfgScale: 7.5,
      schedule: "cosine",
    });
    const s777 = simulateReverseDiffusion({
      promptId: "sun_mountain",
      seed: 777,
      steps: 16,
      cfgScale: 7.5,
      schedule: "cosine",
    });
    expect(s11.finalFrame.psnr).toBeGreaterThanOrEqual(22);
    expect(s2025.finalFrame.psnr).toBeGreaterThanOrEqual(22);
    expect(s777.finalFrame.psnr).toBeGreaterThanOrEqual(22);
    expect(computeGridPsnr(s11.finalFrame.image, s2025.finalFrame.image).psnr).toBeLessThan(28);
    expect(computeGridPsnr(s11.finalFrame.image, s777.finalFrame.image).psnr).toBeLessThan(28);

    const step3 = simulateReverseDiffusion({
      promptId: "sun_mountain",
      seed: 42,
      steps: 3,
      cfgScale: 7.5,
      schedule: "linear",
    });
    const { container } = render(
      <DenoiseFilmstripSvg frames={step3.frames} selectedIdx={3} onSelectFrame={vi.fn()} />,
    );
    expect(container.firstElementChild?.className).toContain("grid-cols-4");

    const script = buildDiffusionSandboxScript(
      { prompt: "It's AI! \"q\" \\ end", steps: 16, cfg: 7.5, seed: 42 },
      "print(DIFF_STATE['prompt'])",
    );
    expect(script).toContain('DIFF_STATE = json.loads("');
    expect(script).not.toContain("json.loads('");

    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=diffusion&step=experiment"]}>
        <AILearningPage />
      </MemoryRouter>,
    );
    const slider = (await screen.findAllByRole("slider"))[0];
    fireEvent.change(slider, { target: { value: "16" } });
    expect(screen.getByText(/通关！画面噪点成功清零/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /关卡 1：3 步废片清晰复原挑战.*✓/ })).toBeInTheDocument();

    fireEvent.change(slider, { target: { value: "3" } });
    expect(screen.queryByText(/通关！画面噪点成功清零/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /关卡 1：3 步废片清晰复原挑战.*✓/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.queryByRole("button", { name: /关卡 1：3 步废片清晰复原挑战.*✓/ })).not.toBeInTheDocument();
    expect(localStorage.getItem("wangsh_ai_diffusion_classroom_v1")).not.toContain('"sharpChallengeWon":true');
  });
});
