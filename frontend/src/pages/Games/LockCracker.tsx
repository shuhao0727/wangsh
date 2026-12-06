/**
 * 密码锁破解游戏 — 枚举法教学
 * 三层难度固定：纯数字 / 字母数字 / 字母数字+特殊字符
 */
import React, { useState, useCallback, useEffect, useRef } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Asterisk,
  BarChart3,
  Check,
  Hash,
  Lightbulb,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  Timer,
  Type,
  Unlock,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CelebrationBurst } from "@/features/woodland/CelebrationBurst";

// ── Password pools (teacher-configurable via localStorage) ──
const DEFAULT_POOLS = {
  numeric: ["3829", "1056", "7491", "2580", "6307", "9142", "0073", "4816"],
  alpha: ["a7k2", "x9m4", "b3t8", "k5p1", "w2n9", "r8j3"],
  mixed: ["#4!2", "@9$5", "&*3#", "!2@4", "$7#1"],
};

type LockType = "numeric" | "alpha" | "mixed";
type CharFeedback = "exact" | "present" | "absent";

type Attempt = {
  id: number;
  guess: string;
  method: string;
  correct: boolean;
  chars: { char: string; status: CharFeedback }[];
  exact: number;
  present: number;
};

type ResultFeedback = {
  msg: string;
  kind: "warning" | "error" | "success" | "info";
};

interface LockMeta {
  name: string;
  shortName: string;
  desc: string;
  icon: React.ReactNode;
  color: string;
  softBg: string;
  charset: string;
  alphabetSize: number;
  example: string;
}

const LOCK_LABELS: Record<LockType, LockMeta> = {
  numeric: {
    name: "数字锁",
    shortName: "数字锁",
    desc: "纯数字 0-9",
    icon: <Hash className="h-4 w-4" aria-hidden="true" />,
    color: "var(--ws-color-primary)",
    softBg: "var(--ws-color-primary-soft)",
    charset: "0-9",
    alphabetSize: 10,
    example: "3829",
  },
  alpha: {
    name: "字母数字锁",
    shortName: "字母数字锁",
    desc: "字母+数字",
    icon: <Type className="h-4 w-4" aria-hidden="true" />,
    color: "var(--ws-color-warning)",
    softBg: "var(--ws-color-warning-soft)",
    charset: "a-z 0-9",
    alphabetSize: 36,
    example: "a7k2",
  },
  mixed: {
    name: "特殊字符锁",
    shortName: "特殊字符锁",
    desc: "特殊字符+字母+数字",
    icon: <Asterisk className="h-4 w-4" aria-hidden="true" />,
    color: "var(--ws-color-violet)",
    softBg: "var(--ws-color-violet-soft)",
    charset: "a-z 0-9 !@#$%^&*",
    alphabetSize: 44,
    example: "#4!2",
  },
};

const METHODS = ["穷举法", "模式分析", "直觉猜测", "已知信息推导"];

function loadPools() {
  try {
    const saved = localStorage.getItem("wangsh_game_lock_pools");
    if (saved) return JSON.parse(saved);
  } catch {
    // Fallback to default pools when storage is unavailable or invalid.
  }
  return DEFAULT_POOLS;
}

function evaluateGuess(
  guess: string,
  target: string,
): {
  chars: { char: string; status: CharFeedback }[];
  exact: number;
  present: number;
} {
  const targetChars = [...target];
  const guessChars = [...guess];
  const statuses: CharFeedback[] = new Array(guessChars.length).fill("absent");
  const remaining: Record<string, number> = {};

  let exact = 0;
  for (let i = 0; i < targetChars.length; i++) {
    if (i < guessChars.length && guessChars[i] === targetChars[i]) {
      statuses[i] = "exact";
      exact += 1;
    } else {
      const ch = targetChars[i];
      remaining[ch] = (remaining[ch] || 0) + 1;
    }
  }

  let present = 0;
  for (let i = 0; i < guessChars.length; i++) {
    if (statuses[i] === "exact") continue;
    const ch = guessChars[i];
    if (remaining[ch] && remaining[ch] > 0) {
      statuses[i] = "present";
      remaining[ch] -= 1;
      present += 1;
    }
  }

  return {
    chars: guessChars.map((char, idx) => ({ char, status: statuses[idx] })),
    exact,
    present,
  };
}

function formatKeyspace(alphabetSize: number, length: number): string {
  if (length <= 0) return "0";
  const count = Math.pow(alphabetSize, length);
  if (!Number.isFinite(count) || count > 1_000_000_000) {
    return `${alphabetSize}^${length}`;
  }
  return `${alphabetSize}^${length} = ${count.toLocaleString("en-US")}`;
}

const CHAR_FEEDBACK_CLASS: Record<CharFeedback, string> = {
  exact:
    "border-[color-mix(in_srgb,var(--ws-color-success)_32%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]",
  present:
    "border-[color-mix(in_srgb,var(--ws-color-warning)_34%,transparent)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]",
  absent:
    "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-text-tertiary",
};

const LockCrackerPage: React.FC = () => {
  const [lockType, setLockType] = useState<LockType>("numeric");
  const [password, setPassword] = useState("");
  const [guess, setGuess] = useState("");
  const [method, setMethod] = useState("穷举法");
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [unlocked, setUnlocked] = useState(false);
  const [revealedCount, setRevealedCount] = useState(0);
  const [result, setResult] = useState<ResultFeedback | null>(null);
  const [roundStartTime, setRoundStartTime] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);
  const [celebrateSignal, setCelebrateSignal] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (unlocked) return;
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - roundStartTime) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [roundStartTime, unlocked]);

  const pickPassword = useCallback((type: LockType) => {
    const savedPool = loadPools()?.[type];
    const pool =
      Array.isArray(savedPool) && savedPool.length > 0 ? savedPool : DEFAULT_POOLS[type];
    setPassword(pool[Math.floor(Math.random() * pool.length)]);
    setAttempts([]);
    setUnlocked(false);
    setRevealedCount(0);
    setResult(null);
    setGuess("");
    setRoundStartTime(Date.now());
    setElapsed(0);
    setTimeout(() => inputRef.current?.focus(), 100);
  }, []);

  useEffect(() => {
    pickPassword(lockType);
  }, [lockType, pickPassword]);

  const maxHints = Math.max(1, password.length - 1);

  const handleGuess = () => {
    const g = guess.trim();
    if (!g) {
      setResult({ msg: "请输入尝试密码", kind: "warning" });
      inputRef.current?.focus();
      return;
    }
    const correct = g === password;
    const evaluation = evaluateGuess(g, password);
    const entry: Attempt = {
      id: attempts.length + 1,
      guess: g,
      method,
      correct,
      chars: evaluation.chars,
      exact: evaluation.exact,
      present: evaluation.present,
    };
    setAttempts((prev) => [...prev, entry]);
    if (correct) {
      setUnlocked(true);
      setCelebrateSignal((c) => c + 1);
      setResult({ msg: "密码正确，锁已打开", kind: "success" });
    } else if (evaluation.exact > 0 || evaluation.present > 0) {
      setResult({
        msg: `密码未完全匹配：位置正确 ${evaluation.exact} 位，字符存在但位置不同 ${evaluation.present} 位`,
        kind: "warning",
      });
      setGuess("");
      inputRef.current?.focus();
    } else {
      setResult({ msg: "密码错误，请继续尝试", kind: "error" });
      setGuess("");
      inputRef.current?.focus();
    }
  };

  const handleHint = () => {
    if (unlocked || !password) return;
    if (revealedCount >= maxHints) {
      setResult({ msg: "已达到本轮最大提示次数，请结合线索完成破译", kind: "info" });
      return;
    }
    const nextCount = revealedCount + 1;
    setRevealedCount(nextCount);
    setResult({
      msg: `提示：第 ${nextCount} 位字符为「${password[nextCount - 1]}」`,
      kind: "info",
    });
    inputRef.current?.focus();
  };

  const handleRestartRound = () => {
    pickPassword(lockType);
  };

  const total = attempts.length;
  const successes = attempts.filter((a) => a.correct).length;
  const rate = total > 0 ? Math.round((successes / total) * 100) : 0;
  const fmtTime = (s: number) => {
    const m = Math.floor(s / 60);
    return `${m}分${String(s % 60).padStart(2, "0")}秒`;
  };
  const config = LOCK_LABELS[lockType];
  const passwordChars = [...password];
  const guessChars = [...guess];

  return (
    <div className="flex min-h-dvh flex-col overflow-x-hidden bg-bg text-text-base">
      {/* Unified 56px Header */}
      <header className="ws-dawn-band sticky top-0 z-[var(--ws-z-sticky)] shrink-0 border-b border-[var(--ws-color-border-secondary)]">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 sm:px-6 lg:h-16 lg:flex-nowrap lg:py-0">
          {/* Left: Back + Title */}
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              variant="ghost"
              size="default"
              asChild
              className="h-[var(--ws-control-height)] shrink-0 gap-1.5 px-2.5 text-sm text-text-secondary hover:text-text-base"
            >
              <a href="/games">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>返回游戏列表</span>
              </a>
            </Button>
            <span
              className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]"
              aria-hidden="true"
            />
            <h1 className="m-0 flex min-w-0 items-center gap-1.5 truncate text-base font-semibold text-text-base">
              <Lock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">密码锁破解</span>
            </h1>
          </div>

          {/* Center: Difficulty / Lock Type Switch */}
          <div
            role="group"
            aria-label="选择密码锁难度"
            className="order-3 flex w-full items-center gap-1 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-shell)] p-0.5 lg:order-none lg:w-auto"
          >
            {(Object.entries(LOCK_LABELS) as [LockType, LockMeta][]).map(([key, cfg]) => {
              const active = lockType === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLockType(key)}
                  aria-pressed={active}
                  className={`flex h-[var(--ws-control-height-sm)] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:flex-initial ${
                    active
                      ? "bg-surface text-text-base ring-1 ring-inset ring-[var(--ws-color-border)]"
                      : "text-text-secondary hover:text-text-base"
                  }`}
                >
                  <span style={{ color: cfg.color }} className="shrink-0">
                    {cfg.icon}
                  </span>
                  <span className="truncate">{cfg.name}</span>
                </button>
              );
            })}
          </div>

          {/* Right: Status Badge + Live Metrics + Reset */}
          <div className="flex shrink-0 items-center gap-2.5">
            <Badge variant={unlocked ? "success" : "neutral"} className="shrink-0 font-medium">
              {unlocked ? "已解锁" : "锁定中"}
            </Badge>
            <div className="hidden items-center gap-3 font-mono text-xs text-text-secondary tabular-nums md:inline-flex">
              <span className="inline-flex items-center gap-1">
                <Timer className="h-3.5 w-3.5 text-text-tertiary" aria-hidden="true" />
                {fmtTime(elapsed)}
              </span>
              <span>{total} 次</span>
            </div>
            <Button
              variant="outline"
              size="default"
              className="h-[var(--ws-control-height)] gap-1.5 px-2.5 text-xs sm:text-sm"
              onClick={handleRestartRound}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>换一把锁</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        {/* Primary Column: Game Board + Rules */}
        <div className="flex min-w-0 flex-col gap-4">
          <section
            aria-label="密码破解工作区"
            className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-surface"
          >
            {/* Level Info Strip (Dew Mist auxiliary band) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-shell)_60%,transparent)] px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm"
                  style={{ color: config.color, backgroundColor: config.softBg }}
                >
                  {config.icon}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-text-base">{config.name}</span>
                    <span className="text-xs text-text-secondary">{config.desc}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-text-tertiary">
                    <span>字符集</span>
                    <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-xs text-text-secondary ring-1 ring-inset ring-[var(--ws-color-border-secondary)]">
                      {config.charset}
                    </code>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-text-secondary tabular-nums">
                <span>
                  密码长度{" "}
                  <strong className="font-semibold text-text-base">{password.length}</strong> 位
                </span>
                <span
                  className="hidden h-3.5 w-px bg-[var(--ws-color-border-secondary)] sm:inline-block"
                  aria-hidden="true"
                />
                <span>
                  组合空间{" "}
                  <strong className="font-semibold text-text-base">
                    {formatKeyspace(config.alphabetSize, password.length)}
                  </strong>
                </span>
              </div>
            </div>

            {/* Lock Stage & Input Area */}
            <div className="flex flex-col items-center gap-5 px-4 py-6 sm:px-6 sm:py-8">
              <div className="flex flex-col items-center text-center">
                <div
                  aria-hidden="true"
                  className={`mb-3 flex h-12 w-12 items-center justify-center rounded-md border transition-transform duration-300 ${
                    unlocked
                      ? "animate-[ws-icon-pop_0.45s_var(--ws-ease-spring)] border-[color-mix(in_srgb,var(--ws-color-success)_28%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                      : "border-[color-mix(in_srgb,var(--ws-color-primary)_22%,transparent)] bg-[var(--ws-color-primary-soft)] text-primary"
                  }`}
                >
                  {unlocked ? <Unlock className="h-6 w-6" /> : <Lock className="h-6 w-6" />}
                </div>
                <div className="text-lg font-semibold text-text-base">
                  {unlocked ? "已破解" : `${config.name} · 已锁定`}
                </div>
                <p className="mt-1 mb-0 text-xs text-text-secondary tabular-nums">
                  {unlocked
                    ? `共尝试 ${total} 次，耗时 ${fmtTime(elapsed)}，成功打开 ${config.name}`
                    : `已尝试 ${total} 次 · 选择破译方法后输入 ${password.length} 位候选密码`}
                </p>
              </div>

              {/* Password Character Slots */}
              <div
                onClick={() => !unlocked && inputRef.current?.focus()}
                className="flex flex-wrap items-center justify-center gap-2"
                aria-hidden="true"
              >
                {passwordChars.map((targetChar, idx) => {
                  const typedChar = guessChars[idx];
                  const isHinted = !unlocked && idx < revealedCount;
                  const isCursor = !unlocked && idx === guessChars.length;

                  let slotClass =
                    "border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] text-text-tertiary";
                  let displayChar = "•";

                  if (unlocked) {
                    slotClass =
                      "animate-[ws-slot-pop_0.3s_var(--ws-ease-spring)] border-[color-mix(in_srgb,var(--ws-color-success)_45%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]";
                    displayChar = targetChar;
                  } else if (typedChar) {
                    slotClass =
                      "animate-[ws-slot-pop_0.22s_var(--ws-ease-spring)] border-primary bg-[var(--ws-color-primary-soft)] text-text-base";
                    displayChar = typedChar;
                  } else if (isHinted) {
                    slotClass =
                      "border-[color-mix(in_srgb,var(--ws-color-warning)_45%,transparent)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]";
                    displayChar = targetChar;
                  } else if (isCursor) {
                    slotClass =
                      "border-[color-mix(in_srgb,var(--ws-color-primary)_60%,transparent)] bg-surface text-text-tertiary ring-2 ring-[var(--ws-color-primary-soft)]";
                  }

                  return (
                    <span
                      key={idx}
                      className={`flex h-12 w-11 items-center justify-center rounded-sm border font-mono text-xl font-semibold tabular-nums transition-colors ${slotClass}`}
                    >
                      {displayChar}
                    </span>
                  );
                })}
              </div>

              {/* Controls: Input + Actions + Method */}
              {!unlocked ? (
                <div className="flex w-full max-w-xl flex-col gap-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Input
                      ref={inputRef}
                      value={guess}
                      onChange={(e) => setGuess(e.target.value)}
                      maxLength={password.length}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleGuess();
                      }}
                      aria-label="输入尝试密码"
                      inputMode={lockType === "numeric" ? "numeric" : "text"}
                      autoComplete="off"
                      className="h-[var(--ws-control-height)] w-full min-w-0 font-mono text-sm font-medium tracking-wider tabular-nums placeholder:font-sans placeholder:tracking-normal sm:flex-1"
                      placeholder={`输入 ${password.length} 位密码（如 ${config.example}）`}
                    />
                    <div className="flex shrink-0 items-center gap-2">
                      <Button onClick={handleGuess} className="h-[var(--ws-control-height)] flex-1 px-3.5 sm:flex-initial">
                        <Search className="h-3.5 w-3.5" aria-hidden="true" />
                        尝试解锁
                      </Button>
                      <Button
                        variant="outline"
                        onClick={handleHint}
                        disabled={revealedCount >= maxHints}
                        className="h-[var(--ws-control-height)] shrink-0 px-2.5 text-xs sm:text-sm"
                        title="逐步揭示 1 位密码线索"
                      >
                        <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>提示</span>
                        <span className="font-mono text-xs text-text-tertiary tabular-nums">
                          {revealedCount}/{maxHints}
                        </span>
                      </Button>
                      <Button
                        variant="outline"
                        onClick={handleRestartRound}
                        className="h-[var(--ws-control-height)] shrink-0 px-2.5 text-xs sm:text-sm"
                        title="重置当前密码锁并清空记录"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>重开</span>
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ws-color-border-secondary)] pt-3 text-xs">
                    <div className="flex items-center gap-2">
                      <label htmlFor="crack-method" className="shrink-0 text-text-secondary">
                        破译方法
                      </label>
                      <select
                        id="crack-method"
                        value={method}
                        onChange={(e) => setMethod(e.target.value)}
                        className="h-[var(--ws-control-height)] min-w-0 cursor-pointer rounded-sm border border-[var(--ws-color-border)] bg-surface px-2.5 text-xs text-text-base transition-colors hover:border-[var(--ws-color-border-strong)] focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-soft)]"
                      >
                        {METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                    <span className="font-mono text-xs text-text-tertiary tabular-nums">
                      已输入 {guessChars.length} / {password.length} 位
                    </span>
                  </div>

                  {result && (
                    <div
                      role="status"
                      aria-live="polite"
                      className={`flex items-center gap-2 rounded-sm border px-3 py-2 text-xs font-medium ${
                        result.kind === "success"
                          ? "border-[color-mix(in_srgb,var(--ws-color-success)_28%,transparent)] bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]"
                          : result.kind === "warning"
                            ? "border-[color-mix(in_srgb,var(--ws-color-warning)_30%,transparent)] bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                            : result.kind === "info"
                              ? "border-[color-mix(in_srgb,var(--ws-color-primary)_24%,transparent)] bg-[var(--ws-color-primary-soft)] text-primary"
                              : "border-[color-mix(in_srgb,var(--ws-color-error)_26%,transparent)] bg-[var(--ws-color-error-soft)] text-destructive"
                      }`}
                    >
                      {result.kind === "success" ? (
                        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : result.kind === "warning" ? (
                        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : result.kind === "info" ? (
                        <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{result.msg}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex w-full max-w-xl flex-col items-center gap-3">
                  {result && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="flex w-full items-center justify-center gap-2 rounded-sm border border-[color-mix(in_srgb,var(--ws-color-success)_28%,transparent)] bg-[var(--ws-color-success-soft)] px-3 py-2 text-sm font-medium text-[var(--ws-color-success)]"
                    >
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{result.msg}</span>
                    </div>
                  )}
                  <Button onClick={handleRestartRound} className="h-[var(--ws-control-height)] px-4">
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    换一把锁，再来一次
                  </Button>
                </div>
              )}
            </div>
          </section>

          {/* Rule & Enumeration Guide (Dew Mist auxiliary panel) */}
          <section
            aria-label="规则与枚举法说明"
            className="rounded-lg border border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-shell)_60%,transparent)] px-4 py-3.5 sm:px-5"
          >
            <div className="grid grid-cols-1 gap-3 text-xs leading-relaxed text-text-secondary sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-[var(--ws-color-border-secondary)]">
              <div className="sm:pr-4">
                <div className="mb-1 font-semibold text-text-base">反馈色说明</div>
                <p className="m-0">
                  <span className="font-medium text-[var(--ws-color-success)]">绿色</span>
                  表示位置与字符均正确，
                  <span className="font-medium text-[var(--ws-color-warning)]">琥珀</span>
                  表示字符存在但位置偏差，
                  <span className="font-medium text-text-tertiary">灰色</span>
                  表示未命中。
                </p>
              </div>
              <div className="sm:px-4">
                <div className="mb-1 font-semibold text-text-base">枚举法要点</div>
                <p className="m-0">
                  按固定顺序系统测试候选组合，避免重复与遗漏；字符集扩大后，总组合空间呈指数级增长。
                </p>
              </div>
              <div className="sm:pl-4">
                <div className="mb-1 font-semibold text-text-base">操作提示</div>
                <p className="m-0">
                  支持按 <kbd className="rounded border border-[var(--ws-color-border)] bg-surface px-1 font-mono text-xs text-text-base">Enter</kbd> 快速提交，可使用「提示」逐步获取线索或随时切换难度。
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Secondary Column: Attempt History + Session Stats */}
        <aside
          aria-label="尝试记录与本局统计"
          className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-surface"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-4 py-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-text-base">
              <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>尝试记录</span>
            </div>
            <span className="font-mono text-xs text-text-tertiary tabular-nums">
              {total} 条
            </span>
          </div>

          {/* Semantic Feedback Legend */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--ws-color-border-secondary)] px-4 py-2 text-xs text-text-tertiary">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[var(--ws-color-success)]"
              />
              位置正确
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[var(--ws-color-warning)]"
              />
              位置偏移
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[var(--ws-color-border-strong)]"
              />
              未命中
            </span>
          </div>

          {/* History Rows */}
          <div className="max-h-72 flex-1 overflow-y-auto divide-y divide-[var(--ws-color-border-secondary)] lg:max-h-96">
            {attempts.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="m-0 text-sm text-text-secondary">还没有尝试记录</p>
                <p className="mt-1 mb-0 text-xs text-text-tertiary">
                  输入候选密码并点击「尝试解锁」开始记录
                </p>
              </div>
            ) : (
              attempts
                .slice()
                .reverse()
                .map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center gap-2.5 px-4 py-2.5 text-xs"
                  >
                    <span className="w-7 shrink-0 font-mono text-text-tertiary tabular-nums">
                      #{String(a.id).padStart(2, "0")}
                    </span>
                    <div
                      className="flex min-w-0 flex-1 flex-wrap items-center gap-1"
                      aria-label={`尝试密码 ${a.guess}`}
                    >
                      {a.chars.map((item, idx) => (
                        <span
                          key={idx}
                          className={`inline-flex h-6 min-w-6 items-center justify-center rounded-sm border px-1 font-mono text-xs font-semibold tabular-nums ${CHAR_FEEDBACK_CLASS[item.status]}`}
                        >
                          {item.char}
                        </span>
                      ))}
                    </div>
                    <span className="max-w-16 shrink-0 truncate text-text-tertiary">
                      {a.method}
                    </span>
                    <span className="flex w-10 shrink-0 items-center justify-end">
                      {a.correct ? (
                        <Check
                          aria-label="正确"
                          className="h-4 w-4 text-[var(--ws-color-success)]"
                        />
                      ) : a.exact > 0 || a.present > 0 ? (
                        <span
                          title="位置正确 / 位置偏移"
                          aria-label={`位置正确 ${a.exact} 位，位置偏移 ${a.present} 位`}
                          className="inline-flex items-center gap-0.5 font-mono text-xs font-semibold tabular-nums"
                        >
                          <span className="text-[var(--ws-color-success)]">{a.exact}</span>
                          <span className="text-text-tertiary">/</span>
                          <span className="text-[var(--ws-color-warning)]">{a.present}</span>
                        </span>
                      ) : (
                        <X aria-label="错误" className="h-4 w-4 text-text-tertiary" />
                      )}
                    </span>
                  </div>
                ))
            )}
          </div>

          {/* Session Stats Footer */}
          <div className="shrink-0 border-t border-[var(--ws-color-border-secondary)] bg-[color-mix(in_srgb,var(--ws-color-surface-2)_70%,transparent)] px-4 py-3.5">
            <div className="mb-2.5 text-xs font-semibold text-text-secondary">本局统计</div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-text-tertiary">总尝试</span>
                <span className="font-mono text-sm font-semibold text-text-base tabular-nums">
                  {total}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-text-tertiary">成功</span>
                <span className="font-mono text-sm font-semibold text-[var(--ws-color-success)] tabular-nums">
                  {successes}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-text-tertiary">成功率</span>
                <span className="font-mono text-sm font-semibold text-[var(--ws-color-warning)] tabular-nums">
                  {rate}%
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-text-tertiary">耗时</span>
                <span className="font-mono text-sm font-semibold text-text-base tabular-nums">
                  {fmtTime(elapsed)}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </main>
      <CelebrationBurst trigger={celebrateSignal} sound="milestone" />
    </div>
  );
};

export default LockCrackerPage;
