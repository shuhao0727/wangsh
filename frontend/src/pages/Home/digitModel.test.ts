import { describe, expect, it } from "vitest";
import { examples, inferDigit, labels, presets, strongestConnections, toggleMiddleStroke, widths } from "./digitModel";

describe("合成数字识别模型", () => {
  it("用固定权重逐层推断三个样例", () => {
    expect(examples).toBe(960);
    expect(widths).toEqual([35, 10, 8, 6, 3]);
    expect(labels).toEqual([0, 1, 8]);
    const winningScores = [0.995340798, 0.998078433, 0.996938465];
    presets.forEach((pixels, index) => {
      const { activations, scores, prediction } = inferDigit(pixels);
      expect(activations.map(layer => layer.length)).toEqual(widths);
      expect(scores.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 12);
      expect(scores[index]).toBeCloseTo(winningScores[index], 8);
      expect(prediction).toBe(labels[index]);
    });
  });

  it("从 0 添一横得到 8，擦去后恢复原图案", () => {
    const eight = toggleMiddleStroke(presets[0]);
    expect(eight).toEqual(presets[2]);
    expect(inferDigit(eight).prediction).toBe(8);
    expect(toggleMiddleStroke(eight)).toEqual(presets[0]);
    expect(inferDigit(presets[0]).prediction).toBe(0);
  });

  it("空输入无预测，连线只取各节点的主要贡献", () => {
    expect(inferDigit(Array(35).fill(0)).prediction).toBeNull();
    const connections = strongestConnections(inferDigit(presets[0]).activations);
    expect(connections.map(edges => edges.length)).toEqual([20, 24, 18, 9]);
    expect(connections[0].every(edge => presets[0][edge.source] === 1)).toBe(true);
  });
});
