/**
 * GameCard — 游戏资源卡片
 * C1 · 玉露清岚等高扁平卡片：用于游戏资源库网格列表，点击打开详情弹窗
 */

import React from "react";
import {
  ArrowRight,
  Brain,
  Compass,
  Download,
  Gamepad2,
  Gauge,
  HardDrive,
  Layers,
  Puzzle,
  Wrench,
  Zap,
} from "lucide-react";
import type { GameResource } from "@services/it/games";
import "../GamesRepo.css";

interface Props {
  game: GameResource;
  onSelect: (game: GameResource) => void;
}

type GameCategoryTone =
  | "indigo"
  | "violet"
  | "primary"
  | "info"
  | "warning"
  | "success"
  | "neutral";

const CATEGORY_TONE_MAP: Record<string, GameCategoryTone> = {
  "益智": "indigo",
  "动作": "warning",
  "冒险": "violet",
  "模拟": "info",
  "策略": "primary",
  "竞速": "success",
  "工具": "primary",
  "其它": "neutral",
};

const FALLBACK_TONES: readonly GameCategoryTone[] = [
  "indigo",
  "violet",
  "primary",
  "info",
  "warning",
  "success",
];

const CATEGORY_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  "益智": Puzzle,
  "动作": Zap,
  "冒险": Compass,
  "模拟": Layers,
  "策略": Brain,
  "竞速": Gauge,
  "工具": Wrench,
  "其它": Gamepad2,
};

const getCategoryTone = (name: string): GameCategoryTone => {
  const preset = CATEGORY_TONE_MAP[name];
  if (preset) return preset;
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_TONES[hash % FALLBACK_TONES.length];
};

const fmtSize = (bytes: number): string => {
  if (bytes === 0) return "未知";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
};

export const GameCard: React.FC<Props> = ({ game, onSelect }) => {
  const tone = getCategoryTone(game.category);
  const CategoryIcon = CATEGORY_ICON_MAP[game.category] ?? Gamepad2;
  const hasDescription = Boolean(game.description?.trim());

  return (
    <button
      type="button"
      onClick={() => onSelect(game)}
      className="it-game-card it-game-tone"
      data-tone={tone}
    >
      <div className="it-game-card-head">
        <span className="it-game-card-icon" aria-hidden="true">
          <CategoryIcon className="it-game-card-icon-glyph" />
        </span>
        <h3 className="it-game-card-title" title={game.title}>
          {game.title}
        </h3>
        <span className="it-game-cat-badge">
          <span className="it-game-cat-dot" aria-hidden="true" />
          {game.category}
        </span>
      </div>

      <p
        className={
          hasDescription
            ? "it-game-card-desc"
            : "it-game-card-desc it-game-card-desc--empty"
        }
      >
        {hasDescription ? game.description : "暂无简介"}
      </p>

      <div className="it-game-card-foot">
        <div className="it-game-card-meta">
          <span className="it-game-card-meta-item" title="文件大小">
            <HardDrive className="it-game-card-meta-icon" aria-hidden="true" />
            <span>{fmtSize(game.file_size)}</span>
          </span>
          <span className="it-game-card-meta-item" title="下载次数">
            <Download className="it-game-card-meta-icon" aria-hidden="true" />
            <span>{game.download_count} 次</span>
          </span>
        </div>

        <span className="it-game-card-cta" aria-hidden="true">
          <span>查看详情</span>
          <ArrowRight className="it-game-card-cta-icon" />
        </span>
      </div>
    </button>
  );
};
