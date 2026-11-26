import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { type inferDigit, labels, layerNames, strongestConnections, widths } from "./digitModel";

const columns = [112, 346, 526, 706, 984];
const columnTones = ["primary", "primary", "sky", "indigo", "output"] as const;
const columnBands = [
  { x: 22, span: 180, tone: "primary" },
  { x: 316, span: 60, tone: "primary" },
  { x: 496, span: 60, tone: "sky" },
  { x: 676, span: 60, tone: "indigo" },
  { x: 870, span: 228, tone: "output" },
] as const;
const hiddenSpacing = [0, 25.5, 30, 36];
const hiddenAccentVars = ["var(--hd-primary)", "var(--hd-sky)", "var(--hd-indigo)"] as const;
const pixelX = (index: number) => 46.5 + (index % 5) * 27;
const pixelY = (index: number) => 93.5 + Math.floor(index / 5) * 27;
const hiddenY = (layer: number, index: number) =>
  195 + (index - (widths[layer] - 1) / 2) * hiddenSpacing[layer];
const outputY = (index: number) => 119 + index * 76;

function connectionPath(layer: number, source: number, target: number) {
  const x0 = layer === 0 ? pixelX(source) + 11.5 : columns[layer] + 12;
  const y0 = layer === 0 ? pixelY(source) + 11.5 : hiddenY(layer, source);
  const x1 = layer === 3 ? 882 : columns[layer + 1] - 12;
  const y1 = layer === 3 ? outputY(target) : hiddenY(layer + 1, target);
  const mid = (x0 + x1) / 2;
  return `M${x0} ${y0} C${mid} ${y0} ${mid} ${y1} ${x1} ${y1}`;
}

function PixelBoard({
  pixels,
  id,
  activeColumn,
  onToggle,
}: {
  pixels: number[];
  id: string;
  activeColumn: boolean;
  onToggle: (index: number) => void;
}) {
  const [active, setActive] = useState(0);
  const cells = useRef<(SVGRectElement | null)[]>([]);
  const litCount = pixels.filter(Boolean).length;

  function onKey(event: KeyboardEvent<SVGRectElement>, index: number) {
    let column = index % 5;
    let row = Math.floor(index / 5);
    switch (event.key) {
      case "ArrowLeft": column = Math.max(0, column - 1); break;
      case "ArrowRight": column = Math.min(4, column + 1); break;
      case "ArrowUp": row = Math.max(0, row - 1); break;
      case "ArrowDown": row = Math.min(6, row + 1); break;
      case " ":
      case "Enter":
        event.preventDefault();
        onToggle(index);
        return;
      default:
        return;
    }
    event.preventDefault();
    cells.current[row * 5 + column]?.focus();
  }

  return (
    <g role="group" aria-label="数字画板，方向键移动，空格或回车切换像素">
      <rect
        className="hd-board"
        x="34"
        y="81"
        width="156"
        height="210"
        rx="14"
        data-active={activeColumn ? "true" : undefined}
      />
      {pixels.map((value, index) => (
        <rect
          key={index}
          x={pixelX(index)}
          y={pixelY(index)}
          width="23"
          height="23"
          rx="4.5"
          className="hd-pixel"
          role="button"
          tabIndex={index === active ? 0 : -1}
          ref={node => { cells.current[index] = node; }}
          aria-label={`第 ${Math.floor(index / 5) + 1} 行第 ${index % 5 + 1} 列`}
          aria-pressed={Boolean(value)}
          fill={value ? `url(#${id}-pixel-lit)` : undefined}
          onFocus={() => setActive(index)}
          onKeyDown={event => onKey(event, index)}
          onClick={event => { event.currentTarget.focus(); onToggle(index); }}
        />
      ))}
      <text x="112" y="316" className="hd-legend" textAnchor="middle">
        点击绘制 · <tspan className="hd-svg-mono">{litCount}/35</tspan>
      </text>
    </g>
  );
}

type DiagramProps = {
  result: ReturnType<typeof inferDigit>;
  layer: number;
  sequence: number;
  onToggle: (index: number) => void;
};

export function NetworkDiagram({ result, layer, sequence, onToggle }: DiagramProps) {
  const id = useId();
  const { activations, scores, prediction } = result;
  const paths = useMemo(
    () =>
      prediction === null
        ? []
        : strongestConnections(activations).map((bundle, index) =>
            bundle.map(edge => ({ ...edge, d: connectionPath(index, edge.source, edge.target) })),
          ),
    [activations, prediction],
  );
  const showOutput = prediction !== null && layer === 4;
  const activeBand = columnBands[layer];

  return (
    <div className="hd-diagram-scroll">
      <svg
        className="hd-diagram"
        viewBox="0 0 1120 338"
        role="group"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}
      >
        <title id={`${id}-title`}>数字识别网络，35 个输入，三层隐藏层，3 个输出</title>
        <desc id={`${id}-desc`}>
          从左至右读取。节点越亮，激活值越大。每个节点仅画出贡献绝对值最大的几条入线。
        </desc>
        <defs>
          <linearGradient id={`${id}-pixel-lit`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--ws-tag-teal)" />
            <stop offset="100%" stopColor="var(--hd-primary)" />
          </linearGradient>
          <linearGradient id={`${id}-edge-0`} x1="172" y1="0" x2="346" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--ws-tag-teal)" />
            <stop offset="100%" stopColor="var(--hd-primary)" />
          </linearGradient>
          <linearGradient id={`${id}-edge-1`} x1="346" y1="0" x2="526" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--hd-primary)" />
            <stop offset="100%" stopColor="var(--hd-sky)" />
          </linearGradient>
          <linearGradient id={`${id}-edge-2`} x1="526" y1="0" x2="706" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--hd-sky)" />
            <stop offset="100%" stopColor="var(--hd-indigo)" />
          </linearGradient>
          <linearGradient id={`${id}-edge-3`} x1="706" y1="0" x2="882" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--hd-indigo)" />
            <stop offset="100%" stopColor="var(--hd-output)" />
          </linearGradient>
          <linearGradient id={`${id}-win-tile`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--ws-tag-teal)" />
            <stop offset="100%" stopColor="var(--hd-primary)" />
          </linearGradient>
          <linearGradient id={`${id}-win-bar`} x1="938" y1="0" x2="1074" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--hd-primary)" />
            <stop offset="100%" stopColor="var(--ws-tag-teal)" />
          </linearGradient>
          <pattern id={`${id}-dots`} width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="11" cy="11" r="1" fill="var(--ws-color-border-strong)" />
          </pattern>
        </defs>

        <rect
          x="202"
          y="56"
          width="668"
          height="274"
          rx="18"
          fill={`url(#${id}-dots)`}
          opacity="0.38"
          aria-hidden="true"
        />

        {prediction !== null && (
          <rect
            x={activeBand.x}
            y="54"
            width={activeBand.span}
            height="278"
            rx="18"
            className="hd-focus-band"
            data-tone={activeBand.tone}
            aria-hidden="true"
          />
        )}

        {layerNames.map((name, index) => {
          const isActive = prediction !== null && layer === index;
          const tone = columnTones[index];
          return (
            <g key={name} textAnchor="middle">
              {isActive && (
                <rect
                  x={columns[index] - 42}
                  y="4"
                  width="84"
                  height="23"
                  rx="11.5"
                  className="hd-layer-pill"
                  data-tone={tone}
                />
              )}
              <text
                x={columns[index]}
                y="15.5"
                dominantBaseline="central"
                className="hd-layer-title"
                data-active={isActive ? tone : undefined}
              >
                {name}
              </text>
              <text
                x={columns[index]}
                y="43"
                className="hd-legend"
                data-active={isActive ? "true" : undefined}
              >
                {index === 0 ? (
                  <>
                    <tspan className="hd-svg-mono">5 × 7</tspan> 像素
                  </>
                ) : index === 4 ? (
                  <>
                    <tspan className="hd-svg-mono">3</tspan> 候选数字
                  </>
                ) : (
                  <>
                    <tspan className="hd-svg-mono">{widths[index]}</tspan> 神经元
                  </>
                )}
              </text>
            </g>
          );
        })}

        {paths.map((bundle, index) => {
          const isCurrent = index === layer;
          const isTraversed = index < layer;
          const stageStroke = `url(#${id}-edge-${index})`;
          return (
            <g key={index} fill="none" aria-hidden="true">
              {bundle.map(edge => (
                <path
                  key={`${edge.source}-${edge.target}`}
                  d={edge.d}
                  stroke={isCurrent || isTraversed ? stageStroke : "var(--hd-edge-muted)"}
                  strokeWidth={
                    isCurrent
                      ? 1.35 + edge.strength * 1.45
                      : isTraversed
                        ? 0.95 + edge.strength * 0.65
                        : 0.85
                  }
                  opacity={
                    isCurrent
                      ? 0.56 + edge.strength * 0.40
                      : isTraversed
                        ? 0.28 + edge.strength * 0.24
                        : 0.24
                  }
                />
              ))}
            </g>
          );
        })}

        <g
          key={sequence}
          className="hd-signals"
          data-stage={String(layer)}
          data-output={layer === 3 ? "true" : undefined}
          aria-hidden="true"
          fill="none"
          strokeLinecap="round"
          strokeWidth="3"
        >
          {paths[layer]?.map(edge => (
            <path key={`${edge.source}-${edge.target}`} d={edge.d} pathLength="1" />
          ))}
        </g>

        <PixelBoard
          pixels={activations[0]}
          id={id}
          activeColumn={prediction !== null && layer === 0}
          onToggle={onToggle}
        />

        {activations.slice(1, 4).map((nodes, index) => {
          const x = columns[index + 1];
          const reached = prediction !== null && layer > index;
          const isColumnActive = prediction !== null && layer === index + 1;
          const accent = hiddenAccentVars[index];
          return (
            <g key={index}>
              <line
                x1={x}
                y1="68"
                x2={x}
                y2="322"
                className="hd-baseline"
                data-active={isColumnActive ? "true" : undefined}
              />
              {nodes.map((activation, node) => {
                const y = hiddenY(index + 1, node);
                const value = reached ? activation : 0;
                const lit = reached && value > 0.35;
                const highActivation = reached && value > 0.52;
                const highContrast = reached && value > 0.55;
                const fillPercent = highContrast
                  ? Math.min(100, Math.round(90 + ((value - 0.55) / 0.45) * 10))
                  : reached
                    ? Math.round(8 + value * 44)
                    : 0;
                const ringStroke = lit
                  ? accent
                  : reached
                    ? `color-mix(in srgb, ${accent} 38%, var(--ws-color-border-strong))`
                    : "var(--ws-color-border-strong)";
                return (
                  <g key={node}>
                    <title>
                      {`${layerNames[index + 1]}，节点 ${node + 1}，${
                        reached ? `激活值 ${value.toFixed(3)}` : "等待上一层传入"
                      }`}
                    </title>
                    {highActivation && (
                      <circle
                        cx={x}
                        cy={y}
                        r="15.5"
                        fill="none"
                        stroke={accent}
                        strokeWidth="1.25"
                        opacity={Math.min(0.45, 0.18 + (value - 0.52) * 0.56)}
                      />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r="12"
                      className="hd-node-ring"
                      data-lit={lit ? "true" : undefined}
                      stroke={ringStroke}
                    />
                    <circle
                      cx={x}
                      cy={y}
                      r="9.6"
                      fill={
                        reached
                          ? `color-mix(in srgb, ${accent} ${fillPercent}%, var(--hd-node-off))`
                          : "var(--hd-node-off)"
                      }
                    />
                    <text
                      x={x}
                      y={y}
                      dominantBaseline="central"
                      textAnchor="middle"
                      className="hd-node-index"
                      fill={
                        highContrast
                          ? "var(--hd-on-accent)"
                          : reached
                            ? "var(--hd-ink)"
                            : "var(--hd-soft-ink)"
                      }
                    >
                      {node + 1}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}

        {labels.map((digit, index) => {
          const y = outputY(index);
          const winner = showOutput && digit === prediction;
          const score = scores[index];
          const barWidth = score >= 0.0005 ? Math.max(4, 136 * score) : 0;
          return (
            <g key={digit}>
              {winner && (
                <rect
                  x="882"
                  y={y - 28}
                  width="204"
                  height="56"
                  rx="12"
                  fill="var(--hd-card)"
                  aria-hidden="true"
                />
              )}
              <rect
                x="882"
                y={y - 28}
                width="204"
                height="56"
                rx="12"
                className="hd-output-card"
                data-winner={winner ? "true" : undefined}
                data-pending={!showOutput ? "true" : undefined}
              />
              <rect
                x="893"
                y={y - 17}
                width="34"
                height="34"
                rx="9"
                className="hd-output-tile"
                data-winner={winner ? "true" : undefined}
                fill={winner ? `url(#${id}-win-tile)` : undefined}
              />
              <text
                x="910"
                y={y}
                dominantBaseline="central"
                textAnchor="middle"
                className="hd-output-digit"
                fill={winner ? "var(--hd-on-accent)" : "var(--hd-ink)"}
              >
                {digit}
              </text>
              {showOutput ? (
                <text
                  x="938"
                  y={y - 7.5}
                  dominantBaseline="central"
                  className="hd-output-score"
                  data-winner={winner ? "true" : undefined}
                  fill={winner ? "var(--hd-primary)" : "var(--hd-soft-ink)"}
                >
                  {`${(score * 100).toFixed(1)}%`}
                </text>
              ) : (
                <text
                  x="1074"
                  y={y - 7.5}
                  dominantBaseline="central"
                  textAnchor="end"
                  className="hd-output-pending"
                >
                  {prediction === null ? "待输入" : "待传导"}
                </text>
              )}
              {winner && (
                <>
                  <rect
                    x="1032"
                    y={y - 17}
                    width="42"
                    height="19"
                    rx="9.5"
                    className="hd-output-badge-bg"
                  />
                  <text
                    x="1053"
                    y={y - 7.5}
                    dominantBaseline="central"
                    textAnchor="middle"
                    className="hd-output-badge"
                  >
                    预测
                  </text>
                </>
              )}
              <rect
                x="938"
                y={y + 8}
                width="136"
                height="6.5"
                rx="3.25"
                className="hd-output-track"
                data-pending={!showOutput ? "true" : undefined}
              />
              {!showOutput && (
                <line
                  x1="944"
                  y1={y + 11.25}
                  x2="1068"
                  y2={y + 11.25}
                  className="hd-output-wait-dash"
                  aria-hidden="true"
                />
              )}
              {showOutput && barWidth > 0 && (
                <rect
                  x="938"
                  y={y + 8}
                  width={barWidth}
                  height="6.5"
                  rx="3.25"
                  fill={winner ? `url(#${id}-win-bar)` : "var(--hd-bar-muted)"}
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
