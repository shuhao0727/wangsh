import React from "react";

interface IllustrationProps {
  className?: string;
}

/**
 * 迷路的小鹿 — 404 页面活态微插画（眨眼 + 动耳 + 浮动问号气泡）
 */
export const LostFawnIllustration: React.FC<IllustrationProps> = ({ className = "h-28 w-28" }) => (
  <svg viewBox="0 0 120 120" fill="none" aria-hidden="true" className={className}>
    <circle cx="60" cy="64" r="46" fill="var(--ws-color-dawn)" />
    <circle cx="60" cy="64" r="40" fill="var(--ws-color-primary-muted)" fillOpacity="0.45" />
    {/* Soft meadow hill */}
    <path
      d="M22 92 Q60 76 98 92 A46 46 0 0 1 22 92 Z"
      fill="var(--ws-color-leaf)"
      fillOpacity="0.28"
    />
    {/* Tiny swaying grass tufts */}
    <path
      className="wl-sway"
      d="M32 88 Q30 81 27 79 M34 88 Q35 80 38 78"
      stroke="var(--ws-color-primary)"
      strokeOpacity="0.45"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <path
      className="wl-sway-alt"
      d="M86 87 Q88 80 92 79"
      stroke="var(--ws-color-primary)"
      strokeOpacity="0.45"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    {/* Fawn shadow */}
    <ellipse cx="60" cy="90" rx="18" ry="4" fill="var(--ws-color-primary)" fillOpacity="0.14" />
    {/* Legs */}
    <line x1="51" y1="73" x2="50" y2="88" stroke="var(--ws-color-fawn)" strokeWidth="4" strokeLinecap="round" />
    <line x1="69" y1="73" x2="70" y2="88" stroke="var(--ws-color-fawn)" strokeWidth="4" strokeLinecap="round" />
    {/* Body */}
    <ellipse cx="60" cy="70" rx="17" ry="12" fill="var(--ws-color-fawn)" />
    <ellipse cx="60" cy="74" rx="10" ry="5" fill="var(--ws-color-dawn)" fillOpacity="0.88" />
    {/* White fawn spots */}
    <circle cx="52" cy="66" r="1.8" fill="var(--ws-color-dawn)" />
    <circle cx="58" cy="63.5" r="1.8" fill="var(--ws-color-dawn)" />
    <circle cx="65" cy="65.5" r="1.8" fill="var(--ws-color-dawn)" />
    {/* Neck & head with gentle tilt */}
    <g className="wl-sway-alt">
      <path d="M55 62 L57 49 L63 49 L65 62 Z" fill="var(--ws-color-fawn)" />
      {/* Twitching ears */}
      <g className="wl-ear-l">
        <ellipse cx="44" cy="36" rx="4.2" ry="9.5" transform="rotate(-28 44 36)" fill="var(--ws-color-fawn)" />
        <ellipse cx="44.5" cy="36.5" rx="2" ry="5.5" transform="rotate(-28 44.5 36.5)" fill="var(--ws-color-dawn)" />
      </g>
      <g className="wl-ear-r">
        <ellipse cx="76" cy="36" rx="4.2" ry="9.5" transform="rotate(28 76 36)" fill="var(--ws-color-fawn)" />
        <ellipse cx="75.5" cy="36.5" rx="2" ry="5.5" transform="rotate(28 75.5 36.5)" fill="var(--ws-color-dawn)" />
      </g>
      {/* Head */}
      <ellipse cx="60" cy="46" rx="15" ry="13.5" fill="var(--ws-color-fawn)" />
      <ellipse cx="60" cy="52" rx="7.5" ry="5.2" fill="var(--ws-color-dawn)" />
      {/* Blinking curious eyes */}
      <g className="wl-blink">
        <circle cx="53.5" cy="45" r="2.2" fill="var(--ws-color-text)" />
        <circle cx="66.5" cy="45" r="2.2" fill="var(--ws-color-text)" />
        <circle cx="54.2" cy="44.2" r="0.7" fill="var(--ws-color-surface)" />
        <circle cx="67.2" cy="44.2" r="0.7" fill="var(--ws-color-surface)" />
      </g>
      {/* Nose */}
      <ellipse cx="60" cy="50.5" rx="2.5" ry="1.8" fill="var(--ws-color-text)" />
    </g>
    {/* Floating question mark leaf bubble */}
    <g className="wl-bob">
      <circle cx="88" cy="30" r="10.5" fill="var(--ws-color-surface)" stroke="var(--ws-color-primary)" strokeOpacity="0.24" strokeWidth="1.5" />
      <text
        x="88"
        y="34.5"
        textAnchor="middle"
        fontSize="13"
        fontWeight="700"
        fill="var(--ws-color-primary)"
      >
        ?
      </text>
    </g>
  </svg>
);

/**
 * 晨光小树芽与蝴蝶 — 空数据（no-data）活态微插画（摇曳嫩芽 + 振翅小蝶）
 */
export const SproutSeedlingIllustration: React.FC<IllustrationProps> = ({ className = "h-14 w-14" }) => (
  <svg viewBox="0 0 72 72" fill="none" aria-hidden="true" className={className}>
    <circle cx="36" cy="36" r="32" fill="var(--ws-color-dawn)" />
    <circle cx="36" cy="36" r="28" fill="var(--ws-color-primary-muted)" fillOpacity="0.48" />
    {/* Soft soil mound */}
    <path
      d="M17 52 Q36 45 55 52"
      stroke="var(--ws-color-fawn)"
      strokeOpacity="0.65"
      strokeWidth="3"
      strokeLinecap="round"
    />
    {/* Gently swaying sprout */}
    <g className="wl-sway">
      <path
        d="M36 50 V28"
        stroke="var(--ws-color-primary)"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M36 39 C25 39 21 32 21 25 C29 25 36 31 36 39 Z"
        fill="var(--ws-color-leaf)"
      />
      <path
        d="M36 34 C46 34 50 27 50 20 C42 20 36 26 36 34 Z"
        fill="var(--ws-color-primary)"
      />
    </g>
    {/* Fluttering little butterfly */}
    <g className="wl-flutter">
      <ellipse cx="49" cy="18" rx="4.2" ry="2.8" transform="rotate(-24 49 18)" fill="var(--ws-color-amber-warm)" fillOpacity="0.9" />
      <ellipse cx="53.5" cy="20.5" rx="3.4" ry="2.2" transform="rotate(18 53.5 20.5)" fill="var(--ws-color-fawn)" fillOpacity="0.88" />
    </g>
  </svg>
);

/**
 * 树洞探头小松鼠 — 搜索无结果（no-results）活态微插画（探头呼吸 + 眨眼 + 枝叶微摆）
 */
export const SquirrelHollowIllustration: React.FC<IllustrationProps> = ({ className = "h-14 w-14" }) => (
  <svg viewBox="0 0 72 72" fill="none" aria-hidden="true" className={className}>
    <circle cx="36" cy="36" r="32" fill="var(--ws-color-dawn)" />
    {/* Tree trunk */}
    <rect x="20" y="18" width="32" height="39" rx="11" fill="var(--ws-color-fawn)" fillOpacity="0.85" />
    {/* Swaying leaf twig on trunk */}
    <path className="wl-sway-alt" d="M51 28 C57 24 60 20 58 17 C54 18 51 22 51 28 Z" fill="var(--ws-color-leaf)" />
    {/* Dark hollow */}
    <ellipse cx="36" cy="40" rx="10.5" ry="12" fill="var(--ws-color-text)" fillOpacity="0.78" />
    {/* Peeking little squirrel */}
    <g className="wl-peek">
      <circle cx="29.5" cy="34" r="3" fill="var(--ws-color-terracotta)" />
      <circle cx="42.5" cy="34" r="3" fill="var(--ws-color-terracotta)" />
      <circle cx="36" cy="41.5" r="8.2" fill="var(--ws-color-terracotta)" />
      <ellipse cx="36" cy="44.5" rx="4.4" ry="2.8" fill="var(--ws-color-dawn)" />
      <g className="wl-blink">
        <circle cx="33" cy="40" r="1.4" fill="var(--ws-color-text)" />
        <circle cx="39" cy="40" r="1.4" fill="var(--ws-color-text)" />
      </g>
      <circle cx="36" cy="43.2" r="1.2" fill="var(--ws-color-text)" />
    </g>
  </svg>
);

/**
 * 温和提醒的小刺猬 — 加载失败（error）活态微插画（眨眼 + 悬浮提示徽章）
 */
export const HedgehogAlertIllustration: React.FC<IllustrationProps> = ({ className = "h-14 w-14" }) => (
  <svg viewBox="0 0 72 72" fill="none" aria-hidden="true" className={className}>
    <circle cx="36" cy="36" r="32" fill="var(--ws-color-dawn)" />
    <circle cx="36" cy="36" r="27" fill="var(--ws-color-amber-warm-soft)" />
    {/* Spiky coat */}
    <path
      d="M16 49 C16 28 29 22 40 24 C50 26 57 35 56 49 Z"
      fill="var(--ws-color-fawn)"
    />
    <path
      d="M21 28 L24 22 L29 26 L34 20 L39 25 L45 21 L48 27 L54 25"
      stroke="var(--ws-color-terracotta)"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Soft snout face */}
    <ellipse cx="44" cy="45" rx="12" ry="9" fill="var(--ws-color-dawn)" />
    <circle className="wl-blink" cx="48.5" cy="42.5" r="1.7" fill="var(--ws-color-text)" />
    <circle cx="55.5" cy="45.5" r="2.1" fill="var(--ws-color-text)" />
    {/* Floating exclamation spark */}
    <g className="wl-bob">
      <circle cx="54" cy="20" r="7" fill="var(--ws-color-surface)" stroke="var(--ws-color-terracotta)" strokeWidth="1.5" />
      <line x1="54" y1="16.5" x2="54" y2="20.5" stroke="var(--ws-color-terracotta)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="54" cy="23.2" r="1.1" fill="var(--ws-color-terracotta)" />
    </g>
  </svg>
);

/**
 * 守门小猫头鹰 — 权限不足（permission-denied）活态微插画（大眼慢眨 + 耳羽微动）
 */
export const OwlGuardIllustration: React.FC<IllustrationProps> = ({ className = "h-14 w-14" }) => (
  <svg viewBox="0 0 72 72" fill="none" aria-hidden="true" className={className}>
    <circle cx="36" cy="36" r="32" fill="var(--ws-color-dawn)" />
    <circle cx="36" cy="36" r="27" fill="var(--ws-color-error-soft)" />
    {/* Branch */}
    <path d="M16 53 H56" stroke="var(--ws-color-fawn)" strokeWidth="3.2" strokeLinecap="round" />
    {/* Ear tufts */}
    <polygon className="wl-ear-l" points="24,25 22,16 31,22" fill="var(--ws-color-primary)" />
    <polygon className="wl-ear-r" points="48,25 50,16 41,22" fill="var(--ws-color-primary)" />
    {/* Body */}
    <ellipse cx="36" cy="37" rx="14.5" ry="15.5" fill="var(--ws-color-primary)" />
    <ellipse cx="36" cy="42" rx="9" ry="9" fill="var(--ws-color-dawn)" fillOpacity="0.92" />
    {/* Big round blinking eyes */}
    <g className="wl-blink">
      <circle cx="30.5" cy="32" r="5" fill="var(--ws-color-surface)" />
      <circle cx="41.5" cy="32" r="5" fill="var(--ws-color-surface)" />
      <circle cx="30.5" cy="32" r="2.2" fill="var(--ws-color-text)" />
      <circle cx="41.5" cy="32" r="2.2" fill="var(--ws-color-text)" />
    </g>
    {/* Beak */}
    <polygon points="36,34.5 33.8,37.8 38.2,37.8" fill="var(--ws-color-amber-warm)" />
  </svg>
);

/**
 * 随机点名选班页宽幅活态林间插画（飘云 + 蹦跳小兔 + 摆耳小鹿 + 唱歌枝头鸟 + 翩翩金蝶）
 */
export const RollCallMeadowHeroIllustration: React.FC<IllustrationProps> = ({
  className = "it-rollcall-hero-art",
}) => (
  <svg viewBox="0 0 280 112" fill="none" aria-hidden="true" className={className}>
    {/* Soft morning sun halo */}
    <circle cx="52" cy="28" r="38" fill="var(--ws-color-dawn)" />
    {/* Gently drifting clouds */}
    <g className="wl-cloud" fill="var(--ws-color-surface)" fillOpacity="0.82">
      <circle cx="56" cy="24" r="9" />
      <circle cx="66" cy="21" r="11" />
      <circle cx="77" cy="24" r="8" />
      <circle cx="212" cy="22" r="8" />
      <circle cx="222" cy="19" r="10" />
      <circle cx="232" cy="22" r="7" />
    </g>
    {/* Distant hill */}
    <path
      d="M8 86 C64 56 128 76 196 60 C232 52 258 60 274 72 L274 106 L8 106 Z"
      fill="var(--ws-color-primary-muted)"
      fillOpacity="0.72"
    />
    {/* Gently swaying sapling on right */}
    <g className="wl-sway">
      <path d="M236 86 V50" stroke="var(--ws-color-fawn)" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="236" cy="42" r="15" fill="var(--ws-color-leaf)" fillOpacity="0.86" />
      <circle cx="224" cy="48" r="11" fill="var(--ws-color-primary)" fillOpacity="0.76" />
      <circle cx="247" cy="48" r="10" fill="var(--ws-color-leaf)" fillOpacity="0.72" />
    </g>
    {/* Foreground sunlit hill */}
    <path
      d="M8 94 C78 72 174 82 274 78 L274 108 L8 108 Z"
      fill="var(--ws-color-leaf)"
      fillOpacity="0.45"
    />
    {/* Wildflowers */}
    <circle cx="44" cy="94" r="2.4" fill="var(--ws-color-surface)" />
    <circle cx="122" cy="98" r="2.6" fill="var(--ws-color-amber-warm)" />
    <circle cx="198" cy="95" r="2.4" fill="var(--ws-color-surface)" />
    {/* Little spotted fawn */}
    <g transform="translate(88, 88)">
      <ellipse cx="0" cy="3" rx="13" ry="3" fill="var(--ws-color-primary)" fillOpacity="0.16" />
      <line x1="-6" y1="-8" x2="-7" y2="2" stroke="var(--ws-color-fawn)" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="6" y1="-8" x2="7" y2="2" stroke="var(--ws-color-fawn)" strokeWidth="2.2" strokeLinecap="round" />
      <ellipse cx="0" cy="-11" rx="11.5" ry="6.2" fill="var(--ws-color-fawn)" />
      <circle cx="-3" cy="-13" r="1.2" fill="var(--ws-color-dawn)" />
      <circle cx="2" cy="-14" r="1.2" fill="var(--ws-color-dawn)" />
      <g className="wl-sway-alt">
        <line x1="8" y1="-13" x2="12" y2="-23" stroke="var(--ws-color-fawn)" strokeWidth="4.2" strokeLinecap="round" />
        <ellipse cx="14.5" cy="-24.5" rx="4.8" ry="3.5" fill="var(--ws-color-fawn)" />
        <ellipse className="wl-ear-l" cx="11.5" cy="-29" rx="1.7" ry="4" transform="rotate(-18 11.5 -29)" fill="var(--ws-color-fawn)" />
        <circle className="wl-blink" cx="16" cy="-25" r="1" fill="var(--ws-color-text)" />
      </g>
    </g>
    {/* Hopping white bunny */}
    <g transform="translate(154, 91)">
      <ellipse cx="0" cy="3" rx="8.5" ry="2.2" fill="var(--ws-color-primary)" fillOpacity="0.15" />
      <g className="wl-hop">
        <ellipse cx="0" cy="-4" rx="7.5" ry="5.5" fill="var(--ws-color-surface)" />
        <circle cx="6.2" cy="-7.2" r="4.2" fill="var(--ws-color-surface)" />
        <ellipse className="wl-ear-r" cx="4.5" cy="-13.5" rx="1.6" ry="4.6" transform="rotate(-14 4.5 -13.5)" fill="var(--ws-color-surface)" />
        <circle cx="-7.5" cy="-3.5" r="2.5" fill="var(--ws-color-surface)" />
        <circle className="wl-blink" cx="7.6" cy="-7.6" r="1" fill="var(--ws-color-text)" />
      </g>
    </g>
    {/* Perched singing bird + floating musical note */}
    <g transform="translate(222, 34)">
      <g className="wl-bob">
        <ellipse cx="0" cy="0" rx="6.2" ry="4.4" fill="var(--ws-color-dawn)" />
        <path d="M-5.5 -1 A6 4 0 0 1 5.5 -1 Z" fill="var(--ws-color-primary)" />
        <polygon points="5.5,-1 9,0 5.5,1.5" fill="var(--ws-color-amber-warm)" />
        <circle className="wl-blink" cx="3" cy="-1.2" r="1" fill="var(--ws-color-text)" />
      </g>
    </g>
    <text className="wl-note" x="206" y="26" fontSize="11" fontWeight="700" fill="var(--ws-color-primary)">♪</text>
    {/* Fluttering golden butterfly */}
    <g transform="translate(132, 42)">
      <g className="wl-flutter">
        <ellipse cx="-3.5" cy="0" rx="4.4" ry="2.8" transform="rotate(-24 -3.5 0)" fill="var(--ws-color-amber-warm)" fillOpacity="0.88" />
        <ellipse cx="3.5" cy="0" rx="4.4" ry="2.8" transform="rotate(24 3.5 0)" fill="var(--ws-color-amber-warm)" fillOpacity="0.88" />
      </g>
    </g>
  </svg>
);

/**
 * 首页晨光林间微徽章（微风摇曳嫩芽 + 轻闪星露）
 */
export const HomeMorningSproutIcon: React.FC<IllustrationProps> = ({ className = "h-4 w-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <g className="wl-sway">
      <path d="M12 20V10" stroke="var(--ws-color-primary)" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M12 14.5C8 14.5 6 11.8 6 8.5C9.5 8.5 12 11 12 14.5Z" fill="var(--ws-color-leaf)" />
      <path d="M12 12C16 12 18 9.3 18 6C14.5 6 12 8.5 12 12Z" fill="var(--ws-color-primary)" />
    </g>
    <circle className="wl-sparkle" cx="17.5" cy="5.2" r="2" fill="var(--ws-color-amber-warm)" />
  </svg>
);

/**
 * AI 助教欢迎画布林间徽章外环（左右对称摇曳嫩枝 + 闪烁星光）
 */
export const WoodlandTutorSprig: React.FC<IllustrationProps> = ({ className = "h-12 w-36" }) => (
  <svg viewBox="0 0 144 48" fill="none" aria-hidden="true" className={className}>
    {/* Left gentle olive/jade botanical sprig */}
    <g className="wl-sway">
      <path d="M46 34 C32 30 22 22 14 14" stroke="var(--ws-color-leaf)" strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="32" cy="24" rx="6" ry="3" transform="rotate(-32 32 24)" fill="var(--ws-color-leaf)" fillOpacity="0.45" />
      <ellipse cx="22" cy="18" rx="5.5" ry="2.8" transform="rotate(-48 22 18)" fill="var(--ws-color-primary)" fillOpacity="0.38" />
      <ellipse cx="36" cy="34" rx="5" ry="2.5" transform="rotate(14 36 34)" fill="var(--ws-color-leaf)" fillOpacity="0.36" />
    </g>
    {/* Right symmetric sprig */}
    <g className="wl-sway-alt">
      <path d="M98 34 C112 30 122 22 130 14" stroke="var(--ws-color-leaf)" strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="112" cy="24" rx="6" ry="3" transform="rotate(32 112 24)" fill="var(--ws-color-leaf)" fillOpacity="0.45" />
      <ellipse cx="122" cy="18" rx="5.5" ry="2.8" transform="rotate(48 122 18)" fill="var(--ws-color-primary)" fillOpacity="0.38" />
      <ellipse cx="108" cy="34" rx="5" ry="2.5" transform="rotate(-14 108 34)" fill="var(--ws-color-leaf)" fillOpacity="0.36" />
    </g>
    {/* Delicate twinkling sunlit pollen dots */}
    <circle className="wl-sparkle" cx="28" cy="10" r="1.8" fill="var(--ws-color-amber-warm)" fillOpacity="0.78" />
    <circle className="wl-sparkle" cx="116" cy="10" r="1.8" fill="var(--ws-color-amber-warm)" fillOpacity="0.78" />
  </svg>
);
