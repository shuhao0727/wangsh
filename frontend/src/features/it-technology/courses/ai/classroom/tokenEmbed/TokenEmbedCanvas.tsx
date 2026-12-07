import React from "react";
import {
  WORD_EMBEDDINGS,
  type AnalogyResult,
  type TokenPiece,
  type WordClusterId,
} from "./tokenEmbedEngine";

const CHIP_PALETTE = [
  "bg-emerald-50 border-emerald-300 text-emerald-900",
  "bg-sky-50 border-sky-300 text-sky-900",
  "bg-amber-50 border-amber-300 text-amber-900",
  "bg-violet-50 border-violet-300 text-violet-900",
  "bg-rose-50 border-rose-300 text-rose-900",
];

const CLUSTER_META: Record<WordClusterId, { label: string; color: string }> = {
  royalty: { label: "王室与性别", color: "#086F60" },
  geo: { label: "国家与首都", color: "#2563EB" },
  fruit: { label: "水果饮食", color: "#D97706" },
  tech: { label: "人工智能", color: "#7C3AED" },
};

/**
 * 1. 子词 Token 彩色切分芯片条（展示模型眼中真实看到的切分单元与整数 ID）
 */
export const TokenPillStrip: React.FC<{
  tokens: TokenPiece[];
  showIds?: boolean;
}> = ({ tokens, showIds = true }) => (
  <div className="flex flex-wrap gap-2">
    {tokens.map((tok, idx) => (
      <div
        key={`${idx}-${tok.tokenId}-${tok.text}`}
        className={`rounded-lg border px-2.5 py-1.5 font-mono text-xs shadow-xs ${
          CHIP_PALETTE[idx % CHIP_PALETTE.length]
        }`}
      >
        <div className="font-medium">
          {tok.text === " " ? "␠(空格)" : `"${tok.text}"`}
        </div>
        {showIds && (
          <div className="text-xs opacity-75">ID: {tok.tokenId}</div>
        )}
      </div>
    ))}
  </div>
);

/**
 * 2. 二维词向量语义星图 + 类比算术平行向量箭头 SVG
 */
export const SemanticStarMapSvg: React.FC<{
  selectedWord?: string;
  onSelectWord?: (word: string) => void;
  analogyFormula?: {
    base: string;
    minus: string;
    plus: string;
    result: AnalogyResult;
  };
}> = ({ selectedWord, onSelectWord, analogyFormula }) => {
  const wSvg = 560;
  const hSvg = 300;
  const padL = 28;
  const padR = 28;
  const padT = 34;
  const padB = 34;
  const pW = wSvg - padL - padR;
  const pH = hSvg - padT - padB;

  const toX = (mx: number) => padL + (mx / 100) * pW;
  const toY = (my: number) => padT + (my / 100) * pH;

  const getWordPos = (word: string) => {
    const item = WORD_EMBEDDINGS.find((w) => w.word === word);
    return item ? { x: toX(item.mapX), y: toY(item.mapY) } : null;
  };

  const pMinus = analogyFormula ? getWordPos(analogyFormula.minus) : null;
  const pPlus = analogyFormula ? getWordPos(analogyFormula.plus) : null;
  const pBase = analogyFormula ? getWordPos(analogyFormula.base) : null;
  const pRes = analogyFormula ? getWordPos(analogyFormula.result.bestWord) : null;

  return (
    <svg
      viewBox={`0 0 ${wSvg} ${hSvg}`}
      className="block h-auto w-full rounded-xl border border-[var(--ws-color-border-secondary)] bg-[#FAFCFC]"
    >
      <defs>
        <marker
          id="vecArrowBlue"
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L0,6 L7,3 z" fill="#2563EB" />
        </marker>
        <marker
          id="vecArrowGreen"
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L0,6 L7,3 z" fill="#086F60" />
        </marker>
      </defs>

      <text x={padL} y={20} fontSize={12} fontWeight={550} fill="var(--ws-color-text-secondary)">
        词向量语义星图（同簇距离相近，对应关系形成平行向量箭头）
      </text>

      <rect x={padL} y={padT} width={pW} height={pH} rx={8} fill="#FFFFFF" stroke="#E2E8F0" />

      {/* 类比平行向量位移箭头：minus -> plus 与 base -> result */}
      {pMinus && pPlus && (
        <line
          x1={pMinus.x}
          y1={pMinus.y}
          x2={pPlus.x}
          y2={pPlus.y}
          stroke="#2563EB"
          strokeWidth={2.2}
          strokeDasharray="5 3"
          markerEnd="url(#vecArrowBlue)"
        />
      )}
      {pBase && pRes && (
        <line
          x1={pBase.x}
          y1={pBase.y}
          x2={pRes.x}
          y2={pRes.y}
          stroke="#086F60"
          strokeWidth={2.5}
          markerEnd="url(#vecArrowGreen)"
        />
      )}

      {WORD_EMBEDDINGS.map((item) => {
        const cx = toX(item.mapX);
        const cy = toY(item.mapY);
        const col = CLUSTER_META[item.cluster].color;
        const highlighted =
          selectedWord === item.word || analogyFormula?.result.bestWord === item.word;

        return (
          <g
            key={item.word}
            role={onSelectWord ? "button" : undefined}
            tabIndex={onSelectWord ? 0 : undefined}
            aria-label={onSelectWord ? `选择词语 ${item.word}` : undefined}
            onClick={() => onSelectWord?.(item.word)}
            onKeyDown={(e) => {
              if (!onSelectWord) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectWord(item.word);
              }
            }}
            className="cursor-pointer"
          >
            <circle
              cx={cx}
              cy={cy}
              r={highlighted ? 8 : 5.5}
              fill={highlighted ? col : "#FFFFFF"}
              stroke={col}
              strokeWidth={2.2}
            />
            <text
              x={cx}
              y={cy - 10}
              textAnchor="middle"
              fontSize={12}
              fontWeight={highlighted ? 550 : 500}
              fill={highlighted ? col : "var(--ws-color-text)"}
              paintOrder="stroke"
              stroke="#FAFCFC"
              strokeWidth={3}
              strokeLinejoin="round"
            >
              {item.word}
            </text>
          </g>
        );
      })}

      {/* 底部图例 */}
      {(["royalty", "geo", "fruit", "tech"] as const).map((cid, idx) => (
        <g key={cid} transform={`translate(${padL + idx * 130}, ${hSvg - 13})`}>
          <circle cx={6} cy={-4} r={4.5} fill={CLUSTER_META[cid].color} />
          <text x={16} y={0} fontSize={12} fill="#475569">
            {CLUSTER_META[cid].label}
          </text>
        </g>
      ))}
    </svg>
  );
};

/**
 * 3. 余弦相似度仪表条 SVG
 */
export const CosineAngleSvg: React.FC<{
  wordA: string;
  wordB: string;
  similarity: number;
}> = ({ wordA, wordB, similarity }) => {
  const clamped = Math.max(-1, Math.min(1, similarity));
  const angleDeg = Math.round((Math.acos(clamped) * 180) / Math.PI);
  const pct = ((clamped + 1) / 2) * 100;

  return (
    <div className="space-y-2 rounded-xl border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] p-4 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-medium text-[var(--ws-color-text)]">
          向量夹角对比：「{wordA}」 vs 「{wordB}」
        </span>
        <span className="font-mono font-medium text-[var(--ws-color-primary)]">
          cos = {clamped.toFixed(3)}（约 {angleDeg}°）
        </span>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]">
        <div
          className="h-full rounded-full bg-[var(--ws-color-primary)] transition-all"
          style={{ width: `${Math.max(4, Math.round(pct))}%` }}
        />
      </div>
      <div className="flex justify-between font-mono text-xs text-[var(--ws-color-text-tertiary)]">
        <span>-1.0 反向 (180°)</span>
        <span>0.0 无关 (90°)</span>
        <span>+1.0 同义 (0°)</span>
      </div>
    </div>
  );
};
