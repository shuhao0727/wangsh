import React from "react";
import {
  SHAPE_LABELS,
  type EndToEndCurvePoint,
  type ShapeClassId,
  type ShapeSample,
} from "./mlToDlEngine";

/**
 * 1. 8×8 图形样本评估画廊（对比真实标签 vs 模型判别结果）
 */
export const ShapeSampleGridSvg: React.FC<{
  items: { sample: ShapeSample; predicted: ShapeClassId; correct: boolean }[];
  maxShow?: number;
}> = ({ items, maxShow = 8 }) => {
  const shown = items.slice(0, maxShow);
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {shown.map(({ sample, predicted, correct }) => (
        <div
          key={sample.id}
          className={`rounded-lg border p-2 text-xs ${
            correct
              ? "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
              : "border-red-300 bg-red-50/70"
          }`}
        >
          <div className="mb-1.5 flex items-center justify-between font-mono">
            <span className="font-medium text-[var(--ws-color-text)]">
              真:{SHAPE_LABELS[sample.label].name}
            </span>
            <span
              className={`font-medium ${
                correct ? "text-[var(--ws-color-success)]" : "text-red-600"
              }`}
            >
              {correct ? "✓" : `误→${SHAPE_LABELS[predicted].name}`}
            </span>
          </div>
          <div className="grid grid-cols-8 gap-0.5 rounded bg-[var(--ws-color-surface-2)] p-1">
            {sample.grid.flatMap((row, r) =>
              row.map((v, c) => (
                <div
                  key={`${r}-${c}`}
                  className={`aspect-square rounded-sm ${
                    v > 0.5 ? "bg-slate-800" : "bg-[var(--ws-color-surface)]"
                  }`}
                />
              )),
            )}
          </div>
        </div>
      ))}
    </div>
  );
};

/**
 * 2. 传统机器学习 vs 深度学习范式双流向图 SVG
 */
export const ParadigmPipelineSvg: React.FC<{
  focusMode: "ml" | "dl";
  onSelectMode: (m: "ml" | "dl") => void;
  learnedMaps?: { stage: string; detectorName: string; sampleMap: number[][] }[];
}> = ({ focusMode, onSelectMode, learnedMaps = [] }) => {
  const wSvg = 560;
  const hSvg = 236;
  const mlActive = focusMode === "ml";

  return (
    <div className="space-y-3">
      <svg
        viewBox={`0 0 ${wSvg} ${hSvg}`}
        className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
      >
        {/* 传统 ML 路线 */}
        <g
          onClick={() => onSelectMode("ml")}
          role="button"
          tabIndex={0}
          aria-label="聚焦传统机器学习路线"
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelectMode("ml");
            }
          }}
          className="cursor-pointer"
        >
          <rect
            x={16}
            y={18}
            width={528}
            height={88}
            rx={10}
            fill={mlActive ? "#EFF6FF" : "#FFFFFF"}
            stroke={mlActive ? "#2563EB" : "#CBD5E1"}
            strokeWidth={mlActive ? 2 : 1}
          />
          <text x={30} y={40} fontSize={12} fontWeight={550} fill="#1E40AF">
            路线 A · 传统机器学习（人工特征工程 + 简单分类器）
          </text>
          {[
            { x: 30, w: 98, title: "原始 8×8 图", tone: "#F8FAFC" },
            { x: 154, w: 144, title: "人类手写规则算子", tone: "#FEF3C7" },
            { x: 324, w: 94, title: "固定分类器", tone: "#F8FAFC" },
            { x: 444, w: 88, title: "易受偏移影响", tone: "#FEE2E2" },
          ].map((box, idx) => (
            <g key={box.title}>
              <rect
                x={box.x}
                y={52}
                width={box.w}
                height={40}
                rx={6}
                fill={box.tone}
                stroke="#CBD5E1"
              />
              <text
                x={box.x + box.w / 2}
                y={76}
                textAnchor="middle"
                fontSize={12}
                fontWeight={500}
                fill="var(--ws-color-text)"
              >
                {box.title}
              </text>
              {idx < 3 && (
                <text x={box.x + box.w + 8} y={76} fontSize={13} fill="#64748B">
                  →
                </text>
              )}
            </g>
          ))}
        </g>

        {/* 深度学习端到端路线 */}
        <g
          onClick={() => onSelectMode("dl")}
          role="button"
          tabIndex={0}
          aria-label="聚焦端到端深度学习路线"
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelectMode("dl");
            }
          }}
          className="cursor-pointer"
        >
          <rect
            x={16}
            y={124}
            width={528}
            height={94}
            rx={10}
            fill={!mlActive ? "#E6F4F1" : "#FFFFFF"}
            stroke={!mlActive ? "#086F60" : "#CBD5E1"}
            strokeWidth={!mlActive ? 2 : 1}
          />
          <text x={30} y={147} fontSize={12} fontWeight={550} fill="#086F60">
            路线 B · 固定多方向局部卷积基元 + 端到端自动加权分类层
          </text>
          {[
            { x: 30, w: 86, title: "原始图像", tone: "#FFFFFF" },
            { x: 138, w: 124, title: "固定局部卷积基元", tone: "#CCFBF1" },
            { x: 284, w: 124, title: "端到端自动加权层", tone: "#A7F3D0" },
            { x: 430, w: 100, title: "反向传播联调", tone: "#086F60", white: true },
          ].map((box, idx) => (
            <g key={box.title}>
              <rect
                x={box.x}
                y={160}
                width={box.w}
                height={42}
                rx={6}
                fill={box.tone}
                stroke={box.white ? "#086F60" : "#94A3B8"}
              />
              <text
                x={box.x + box.w / 2}
                y={185}
                textAnchor="middle"
                fontSize={12}
                fontWeight={500}
                fill={box.white ? "#FFFFFF" : "var(--ws-color-text)"}
              >
                {box.title}
              </text>
              {idx < 3 && (
                <text x={box.x + box.w + 8} y={185} fontSize={13} fill="#086F60">
                  →
                </text>
              )}
            </g>
          ))}
        </g>
      </svg>

      {learnedMaps.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {learnedMaps.map((m) => (
            <div
              key={m.detectorName}
              className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-3 text-xs"
            >
              <div className="font-medium text-[var(--ws-color-primary)]">{m.detectorName}</div>
              <div className="mb-2 text-[var(--ws-color-text-tertiary)]">{m.stage}</div>
              <div className="grid grid-cols-6 gap-0.5 rounded bg-[var(--ws-color-surface-2)] p-1">
                {m.sampleMap.flatMap((row, r) =>
                  row.map((v, c) => (
                    <div
                      key={`${r}-${c}`}
                      className="aspect-square rounded-sm"
                      style={{
                        backgroundColor:
                          v > 0.2
                            ? `rgba(8, 111, 96, ${Math.min(0.92, 0.16 + v * 0.22).toFixed(2)})`
                            : "#FFFFFF",
                      }}
                    />
                  )),
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * 3. 手工特征上限基线 vs 端到端深度学习收敛曲线 SVG
 */
export const MlVsDlCurveSvg: React.FC<{
  handAcc: number;
  dlHistory: EndToEndCurvePoint[];
}> = ({ handAcc, dlHistory }) => {
  const wSvg = 520;
  const hSvg = 200;
  const padL = 48;
  const padR = 24;
  const padT = 26;
  const padB = 34;
  const pW = wSvg - padL - padR;
  const pH = hSvg - padT - padB;
  const maxEp = Math.max(10, dlHistory[dlHistory.length - 1]?.epoch ?? 60);

  const pts = dlHistory
    .map((pt) => {
      const x = padL + (pt.epoch / maxEp) * pW;
      const y = padT + (1 - pt.accuracy / 100) * pH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const handY = padT + (1 - handAcc / 100) * pH;
  const fin = dlHistory[dlHistory.length - 1];

  return (
    <svg
      viewBox={`0 0 ${wSvg} ${hSvg}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <text x={padL} y={18} fontSize={12} fontWeight={550} fill="var(--ws-color-text-secondary)">
        测试集准确率曲线（端到端训练 ↑ vs 人工固定特征基线）
      </text>
      <rect x={padL} y={padT} width={pW} height={pH} fill="#FFFFFF" stroke="#E2E8F0" />
      {[0, 50, 100].map((v) => {
        const y = padT + (1 - v / 100) * pH;
        return (
          <g key={v}>
            <line x1={padL} y1={y} x2={padL + pW} y2={y} stroke="#F1F5F9" />
            <text x={padL - 8} y={y + 4} textAnchor="end" fontSize={12} fill="#64748B" className="font-mono">
              {v}%
            </text>
          </g>
        );
      })}
      <line
        x1={padL}
        y1={handY}
        x2={padL + pW}
        y2={handY}
        stroke="#D97706"
        strokeWidth={2}
        strokeDasharray="6 4"
      />
      <text
        x={padL + 8}
        y={Math.max(padT + 14, handY - 6)}
        fontSize={12}
        fontWeight={550}
        fill="#B45309"
      >
        手工特征上限 {handAcc.toFixed(1)}%
      </text>
      {pts && <polyline fill="none" stroke="#086F60" strokeWidth={2.8} points={pts} />}
      {fin && (
        <text
          x={padL + pW - 6}
          y={Math.max(padT + 14, padT + (1 - fin.accuracy / 100) * pH - 8)}
          textAnchor="end"
          fontSize={12}
          fontWeight={550}
          fill="#086F60"
        >
          端到端 {fin.accuracy.toFixed(1)}%
        </text>
      )}
      <text x={padL} y={hSvg - 10} fontSize={12} fill="#64748B" className="font-mono">
        Epoch 1
      </text>
      <text x={padL + pW} y={hSvg - 10} textAnchor="end" fontSize={12} fill="#64748B" className="font-mono">
        Epoch {maxEp}
      </text>
    </svg>
  );
};
