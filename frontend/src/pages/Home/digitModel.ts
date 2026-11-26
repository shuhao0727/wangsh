import model from "./deep-weights.json";

export const { labels, widths, examples } = model;
export const layerNames = ["输入层", "隐藏层一", "隐藏层二", "隐藏层三", "输出层"];
export const presets = model.base.map(rows => rows.join("").split("").map(Number));
const middleStroke = [16, 17, 18];

export function hasMiddleStroke(pixels: number[]) {
  return middleStroke.every(index => pixels[index] === 1);
}

export function toggleMiddleStroke(pixels: number[]) {
  const value = hasMiddleStroke(pixels) ? 0 : 1;
  return pixels.map((pixel, index) => middleStroke.includes(index) ? value : pixel);
}

export function inferDigit(pixels: number[]) {
  const activations = [pixels];
  for (const [layer, weights] of model.weights.entries()) {
    const input = activations[layer];
    const scores = model.bias[layer].map((bias, target) =>
      input.reduce((sum, value, source) => sum + value * weights[source][target], bias),
    );
    if (layer < model.weights.length - 1) {
      activations.push(scores.map(score => 1 / (1 + Math.exp(-score))));
    } else {
      const maximum = Math.max(...scores);
      const exponents = scores.map(score => Math.exp(score - maximum));
      const total = exponents.reduce((sum, value) => sum + value, 0);
      activations.push(exponents.map(value => value / total));
    }
  }
  const scores = activations[activations.length - 1];
  const prediction = pixels.some(Boolean) ? labels[scores.indexOf(Math.max(...scores))] : null;
  return { activations, scores, prediction };
}

// Only the strongest incoming contributions are drawn. Inference uses every weight.
export function strongestConnections(activations: number[][]) {
  return model.weights.map((weights, layer) => model.bias[layer].flatMap((_, target) => {
    const ranked = activations[layer].map((value, source) => ({
      source, magnitude: Math.abs(value * weights[source][target]),
    })).filter(edge => edge.magnitude > 0)
      .sort((a, b) => b.magnitude - a.magnitude)
      .slice(0, layer === 0 ? 2 : 3);
    return ranked.map(({ source, magnitude }) => ({ source, target, strength: magnitude / ranked[0].magnitude }));
  }));
}
