import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AILearningPage from "../../LearningPage";
import { KernelCellInput } from "./CnnCanvas";
import {
  applyConv2d,
  classifyDigitFlatBaseline,
  classifyDigitWithCnn,
  CNN_DIGIT_TEMPLATES,
  CNN_QUIZ_QUESTIONS,
  compareMlpVsCnnParams,
  evaluateHorizontalKernelChallenge,
  shiftImage2d,
} from "./cnnEngine";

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

describe("第 3 课《卷积神经网络 CNN》引擎与五步课堂", () => {
  it("applyConv2d 与 maxPool2x2 数值精确，参数对比显著压缩", () => {
    const img = [
      [1, 1, 1, 1],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    const hk = [
      [1, 1, 1],
      [0, 0, 0],
      [-1, -1, -1],
    ];
    const res = applyConv2d(img, hk, { stride: 1, zeroPad: 0 });
    expect(res.rawMap).toEqual([
      [3, 3],
      [3, 3],
    ]);
    expect(res.pooledMap).toEqual([[3]]);

    const cmp = compareMlpVsCnnParams(12, 1, 4, 3, 10);
    expect(cmp.totalCnnParams).toBeLessThan(cmp.mlpFirstLayerParams);
  });

  it("轻量 4 通道 CNN 正确识别全部 0–9 标准数字，且平移后鲁棒性高于平铺基线", () => {
    for (let d = 0; d < 10; d += 1) {
      const pred = classifyDigitWithCnn(CNN_DIGIT_TEMPLATES[d]);
      expect(pred.predictedDigit).toBe(d);
    }

    let cnnShiftOk = 0;
    let flatShiftOk = 0;
    for (let d = 0; d < 10; d += 1) {
      const shifted = shiftImage2d(CNN_DIGIT_TEMPLATES[d], 1, 0);
      if (classifyDigitWithCnn(shifted).predictedDigit === d) cnnShiftOk += 1;
      if (classifyDigitFlatBaseline(shifted).predictedDigit === d) flatShiftOk += 1;
    }
    expect(cnnShiftOk).toBeGreaterThanOrEqual(8);
    expect(cnnShiftOk).toBeGreaterThanOrEqual(flatShiftOk);
  });

  it("横边检测器关卡能区分横边核与普通平均核", () => {
    const good = evaluateHorizontalKernelChallenge([
      [1, 1, 1],
      [0, 0, 0],
      [-1, -1, -1],
    ]);
    expect(good.passed).toBe(true);

    const bad = evaluateHorizontalKernelChallenge([
      [1, 1, 1],
      [1, 1, 1],
      [1, 1, 1],
    ]);
    expect(bad.passed).toBe(false);
  });

  it("微检验题库包含 5 道 4 选项题目且键位全覆盖", () => {
    expect(CNN_QUIZ_QUESTIONS).toHaveLength(5);
    for (const q of CNN_QUIZ_QUESTIONS) {
      expect(q.options.map((o) => o.key)).toEqual(["A", "B", "C", "D"]);
    }
    expect(new Set(CNN_QUIZ_QUESTIONS.map((q) => q.answer)).size).toBe(4);
  });

  it("通过 /it-technology/ai?lesson=cnn-vision 走通全 5 步课堂", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=cnn-vision"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText(/猜出背后用了哪种 3×3 滤镜/)).toBeInTheDocument();
    expect(screen.getByText(/神秘滤镜权重已遮蔽/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "学生任务单" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /横边检测核/ }));
    expect(screen.queryByText(/神秘滤镜权重已遮蔽/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /进入 ② 小组探究/ }));
    expect(screen.getByText(/输入图像（12×12/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /带着发现进 ③ 理论讲解/ }));
    expect(screen.getByText(/为什么电脑看 1000×1000 照片不能直接用全连接硬连/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /4.*试验探究/ }));
    fireEvent.click(screen.getByRole("button", { name: /手写数字 CNN 实时实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /记台账/ }));
    fireEvent.click(screen.getByRole("button", { name: /真 Python 代码接管/ }));
    expect(screen.getByText(/手写 3×3 卷积单窗点积 conv_patch/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText(/当堂微检验（5 题/)).toBeInTheDocument();
  });

  it("对抗关卡正确展示新类别置信度，空画布隐藏特征条并同步 Step 5，底栏重置还原画布", async () => {
    localStorage.clear();
    render(
      <MemoryRouter initialEntries={["/it-technology/ai?lesson=cnn-vision&step=experiment"]}>
        <AILearningPage />
      </MemoryRouter>,
    );

    // 关卡 2：数字 8 抹掉 3 个右上边缘像素翻盘为数字 6，显示新类置信度 71.1% 而非原类 20.5%
    fireEvent.click(await screen.findByRole("button", { name: /关卡 2：/ }));
    fireEvent.click(screen.getByRole("button", { name: "8" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: "手写格 2,8" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: "手写格 2,9" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: "手写格 3,8" }));
    expect(screen.getByText(/判成 6 \(71\.1%\)/)).toBeInTheDocument();
    expect(screen.getByText(/原数字 8 置信度：20\.5%/)).toBeInTheDocument();

    // 舞台 B：清空画板应隐藏 4 通道特征条并提示画布为空，Step 5 卡片也同步显示「画布为空」
    fireEvent.click(screen.getByRole("button", { name: /B\. 手写数字 CNN 实时实验室/ }));
    fireEvent.click(screen.getByRole("button", { name: /清空画板/ }));
    expect(screen.queryByText(/实时提取的 4 通道边缘特征图/)).not.toBeInTheDocument();
    expect(screen.getByText(/画布为空，请在左侧涂画数字/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /汇总成果进 ⑤ 小组汇报/ }));
    expect(screen.getByText("画布为空")).toBeInTheDocument();

    // 底栏重置本课状态：清空持久化状态并恢复默认画布数字 8 与游戏页
    fireEvent.click(screen.getByRole("button", { name: /重置本课状态/ }));
    expect(screen.queryByText("画布为空")).not.toBeInTheDocument();
    expect(screen.getByText(/当前 CNN→8/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^4\s*试验探究/ }));
    expect(screen.queryByRole("button", { name: /关卡 2：.*✓/ })).not.toBeInTheDocument();
  });

  it("KernelCellInput 支持清空与负号中间态输入、越界夹断与方向键步进", () => {
    const onCommit = vi.fn();
    function Harness({ externalVal }: { externalVal?: number }) {
      const [val, setVal] = useState(externalVal ?? 1);
      return (
        <div>
          <KernelCellInput
            value={val}
            min={-5}
            max={5}
            step={1}
            ariaLabel="测试核格子"
            onCommit={(nextVal) => {
              onCommit(nextVal);
              setVal(nextVal);
            }}
          />
          <button type="button" onClick={() => setVal(2)}>
            预设2
          </button>
        </div>
      );
    }

    render(<Harness />);
    const input = screen.getByLabelText("测试核格子") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "" } });
    expect(input.value).toBe("");
    expect(onCommit).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "-" } });
    expect(input.value).toBe("-");
    expect(onCommit).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "-0" } });
    expect(input.value).toBe("-0");
    expect(onCommit).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "-1" } });
    expect(onCommit).toHaveBeenLastCalledWith(-1);
    expect(input.value).toBe("-1");

    fireEvent.change(input, { target: { value: "-9" } });
    expect(onCommit).toHaveBeenLastCalledWith(-5);
    fireEvent.blur(input);
    expect(input.value).toBe("-5");

    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(onCommit).toHaveBeenLastCalledWith(-4);
    expect(input.value).toBe("-4");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(onCommit).toHaveBeenLastCalledWith(-5);
    expect(input.value).toBe("-5");

    fireEvent.click(screen.getByRole("button", { name: "预设2" }));
    expect(input.value).toBe("2");
  });
});
