import { describe, expect, it } from "vitest";
import { inferDigit, presets } from "./digitModel";
import {
  createNetworkAnimState,
  hitTestNetworkNode,
  NODE_POSITIONS,
  renderNetworkCanvas,
  resolveNetworkPalette,
  STAGE_H,
  STAGE_W,
  stepNetworkAnimation,
  type RenderInput,
} from "./networkCanvasRenderer";

function makeInput(overrides: Partial<RenderInput> = {}): RenderInput {
  const result = inferDigit(presets[0]);
  return {
    activations: result.activations,
    scores: result.scores,
    prediction: result.prediction,
    layer: 0,
    running: true,
    reduced: false,
    hoveredPixel: null,
    hoveredNode: null,
    ...overrides,
  };
}

describe("networkCanvasRenderer 物理光流与命中检测", () => {
  it("跨层推进时生成彗星流光，并在推进后收敛输出条与清理粒子", () => {
    const palette = resolveNetworkPalette();
    const input = makeInput({ layer: 0 });
    const state = createNetworkAnimState(input);

    // 推进到隐藏层一，触发齐发彗星与目标节点轻涟漪
    const layer1Input = { ...input, layer: 1 };
    stepNetworkAnimation(state, layer1Input, palette, 0.016);
    expect(state.comets.length).toBeGreaterThan(0);

    // 推进到输出层并运行约 1 秒，获胜数字（0）输出条收敛至接近 1
    const outputInput = { ...input, layer: 4 };
    for (let i = 0; i < 60; i++) {
      stepNetworkAnimation(state, outputInput, palette, 0.016);
    }
    expect(state.outputFill[0]).toBeGreaterThan(0.8);
    expect(state.outputWinGlow[0]).toBeGreaterThan(0.8);

    // 减少动态时立即清空在途彗星并瞬时收敛
    stepNetworkAnimation(state, { ...outputInput, reduced: true }, palette, 0.016);
    expect(state.comets.length).toBe(0);
  });

  it("准确命中隐藏层神经元与输出数字行，空白区域返回 null", () => {
    const h1Node = NODE_POSITIONS[1][3];
    expect(hitTestNetworkNode(h1Node.x, h1Node.y)).toEqual({ layer: 1, index: 3 });

    const outNode = NODE_POSITIONS[4][2];
    expect(hitTestNetworkNode(outNode.x + 40, outNode.y)).toEqual({ layer: 4, index: 2 });

    expect(hitTestNetworkNode(10, 10)).toBeNull();
  });

  it("可在真实 Canvas 2D 上下文中无错渲染完整帧（含悬停与空画板状态）", () => {
    const canvas = document.createElement("canvas");
    canvas.width = STAGE_W;
    canvas.height = STAGE_H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const palette = resolveNetworkPalette();
    const input = makeInput({ layer: 2, hoveredNode: { layer: 2, index: 1 } });
    const state = createNetworkAnimState(input);
    stepNetworkAnimation(state, input, palette, 0.016);
    expect(() => renderNetworkCanvas(ctx, state, input, palette)).not.toThrow();

    const emptyRes = inferDigit(new Array(35).fill(0));
    const emptyInput = makeInput({
      activations: emptyRes.activations,
      scores: emptyRes.scores,
      prediction: emptyRes.prediction,
      layer: 0,
      running: false,
    });
    stepNetworkAnimation(state, emptyInput, palette, 0.016);
    expect(() => renderNetworkCanvas(ctx, state, emptyInput, palette)).not.toThrow();
  });
});
