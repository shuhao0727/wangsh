/**
 * 小游戏管理 — 密码池配置
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Asterisk,
  CheckCircle2,
  Hash,
  RotateCcw,
  Save,
  Type,
} from "lucide-react";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "wangsh_game_lock_pools";

type LockKey = "numeric" | "alpha" | "mixed";
type LockPools = Record<LockKey, string[]>;
type RawPoolInputs = Record<LockKey, string>;

const DEFAULT_POOLS: LockPools = {
  numeric: ["3829", "1056", "7491", "2580", "6307", "9142", "0073", "4816"],
  alpha: ["a7k2", "x9m4", "b3t8", "k5p1", "w2n9", "r8j3"],
  mixed: ["#4!2", "@9$5", "&7*3", "!2@4", "$7#1"],
};

const LOCK_META: ReadonlyArray<{
  key: LockKey;
  title: string;
  desc: string;
  icon: React.ReactNode;
  color: string;
  bg: string;
  hint: string;
  example: string;
}> = [
  {
    key: "numeric",
    title: "数字锁",
    desc: "纯数字密码",
    icon: <Hash className="h-4 w-4" aria-hidden="true" />,
    color: "var(--ws-color-primary)",
    bg: "var(--ws-color-primary-soft)",
    hint: "仅数字 0-9，长度不限",
    example: "3829",
  },
  {
    key: "alpha",
    title: "字母数字锁",
    desc: "字母+数字混合",
    icon: <Type className="h-4 w-4" aria-hidden="true" />,
    color: "var(--ws-color-warning)",
    bg: "var(--ws-color-warning-soft)",
    hint: "字母+数字，长度不限",
    example: "a7k2",
  },
  {
    key: "mixed",
    title: "特殊字符锁",
    desc: "特殊字符+字母+数字",
    icon: <Asterisk className="h-4 w-4" aria-hidden="true" />,
    color: "var(--ws-color-violet)",
    bg: "var(--ws-color-violet-soft)",
    hint: "含特殊字符 !@#$%^&* 等",
    example: "#4!2",
  },
];

/** 每类密码锁允许的字符构成，用于逐条校验并给出内联提示。 */
const CHAR_VALIDATION: Record<
  LockKey,
  { isValid: (value: string) => boolean; message: string }
> = {
  numeric: {
    isValid: (value) => /^[0-9]+$/.test(value),
    message: "仅支持 0-9 数字",
  },
  alpha: {
    isValid: (value) => /^[0-9A-Za-z]+$/.test(value),
    message: "仅支持字母与数字",
  },
  mixed: {
    isValid: (value) => /[^0-9A-Za-z]/.test(value),
    message: "需包含至少 1 个特殊字符",
  },
};

const parsePoolInput = (value: string): string[] =>
  value.split(/[,，\s]+/).filter(Boolean);

const poolsToRawInputs = (pools: LockPools): RawPoolInputs => ({
  numeric: pools.numeric.join(", "),
  alpha: pools.alpha.join(", "),
  mixed: pools.mixed.join(", "),
});

const loadInitialPools = (): LockPools => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return DEFAULT_POOLS;
    const parsed = JSON.parse(saved) as Partial<Record<LockKey, unknown>>;
    return {
      numeric: Array.isArray(parsed.numeric)
        ? parsed.numeric.map(String)
        : DEFAULT_POOLS.numeric,
      alpha: Array.isArray(parsed.alpha)
        ? parsed.alpha.map(String)
        : DEFAULT_POOLS.alpha,
      mixed: Array.isArray(parsed.mixed)
        ? parsed.mixed.map(String)
        : DEFAULT_POOLS.mixed,
    };
  } catch {
    return DEFAULT_POOLS;
  }
};

const arePoolsEqual = (a: LockPools, b: LockPools): boolean =>
  LOCK_META.every(({ key }) => {
    const listA = a[key];
    const listB = b[key];
    return (
      listA.length === listB.length &&
      listA.every((item, idx) => item === listB[idx])
    );
  });

const GameConfigPage: React.FC = () => {
  const navigate = useNavigate();
  const [savedPools, setSavedPools] = useState<LockPools>(() =>
    loadInitialPools(),
  );
  const [rawInputs, setRawInputs] = useState<RawPoolInputs>(() =>
    poolsToRawInputs(loadInitialPools()),
  );
  const textareaRefs = useRef<Partial<Record<LockKey, HTMLTextAreaElement | null>>>(
    {},
  );

  const pools = useMemo<LockPools>(
    () => ({
      numeric: parsePoolInput(rawInputs.numeric),
      alpha: parsePoolInput(rawInputs.alpha),
      mixed: parsePoolInput(rawInputs.mixed),
    }),
    [rawInputs],
  );

  const emptyLocks = useMemo(
    () => LOCK_META.filter(({ key }) => pools[key].length === 0),
    [pools],
  );

  // 逐条校验字符构成：数字锁只能含数字、字母数字锁不能混入符号等。
  const invalidEntries = useMemo<Record<LockKey, string[]>>(
    () => ({
      numeric: pools.numeric.filter(
        (value) => !CHAR_VALIDATION.numeric.isValid(value),
      ),
      alpha: pools.alpha.filter(
        (value) => !CHAR_VALIDATION.alpha.isValid(value),
      ),
      mixed: pools.mixed.filter(
        (value) => !CHAR_VALIDATION.mixed.isValid(value),
      ),
    }),
    [pools],
  );

  const locksWithCharIssues = useMemo(
    () => LOCK_META.filter(({ key }) => invalidEntries[key].length > 0),
    [invalidEntries],
  );

  const totalPasswords = useMemo(
    () => LOCK_META.reduce((sum, lock) => sum + pools[lock.key].length, 0),
    [pools],
  );

  const isDirty = useMemo(
    () => !arePoolsEqual(pools, savedPools),
    [pools, savedPools],
  );

  const isDefault = useMemo(
    () => arePoolsEqual(pools, DEFAULT_POOLS),
    [pools],
  );

  const updatePool = (key: LockKey, value: string) => {
    setRawInputs((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetDefaults = () => {
    setRawInputs(poolsToRawInputs(DEFAULT_POOLS));
    showMessage.info?.("已填充默认密码池，点击保存生效");
  };

  const handleSave = useCallback(() => {
    const emptyPool = emptyLocks[0];
    if (emptyPool) {
      textareaRefs.current[emptyPool.key]?.focus();
      showMessage.error(`请为${emptyPool.title}至少填写一个密码`);
      return;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pools));
    setSavedPools(pools);
    setRawInputs(poolsToRawInputs(pools));
    showMessage.success("密码池已保存");
  }, [emptyLocks, pools]);

  // Ctrl+S / Cmd+S 快捷保存，与编辑器页面保持一致。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave]);

  // 未保存时拦截刷新/关闭。
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  return (
    <div className="ws-embedded-controls flex h-dvh flex-col overflow-y-auto bg-[var(--ws-color-bg)] text-text-base">
      <header className="sticky top-0 z-10 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <div className="mx-auto flex h-14 w-full max-w-[56rem] flex-wrap items-center justify-between gap-3 px-4 sm:px-6 max-[640px]:h-auto max-[640px]:min-h-14 max-[640px]:py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 px-2.5 text-sm text-text-secondary hover:text-text-base"
              onClick={() => navigate("/admin/it-technology")}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              返回
            </Button>
            <span
              className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]"
              aria-hidden="true"
            />
            <h1 className="truncate text-sm font-semibold text-text-base sm:text-base">
              密码锁破解 · 密码池配置
            </h1>
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums ${
                isDirty
                  ? "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]"
                  : "bg-[var(--ws-color-surface-2)] text-[var(--ws-color-text-tertiary)]"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isDirty
                    ? "bg-[var(--ws-color-warning)]"
                    : "bg-[var(--ws-color-success)]"
                }`}
              />
              {isDirty ? "未保存" : "已保存"}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden items-center gap-1 text-xs text-text-tertiary lg:inline-flex">
              <kbd className="rounded border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-1 py-0.5 font-mono text-xs text-text-tertiary">
                Ctrl/⌘+S
              </kbd>
              保存
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-sm"
              onClick={handleResetDefaults}
              disabled={isDefault}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              恢复默认
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 shrink-0 gap-1.5 px-3 text-sm"
              onClick={handleSave}
              title="保存密码池（Ctrl/Cmd+S）"
              aria-keyshortcuts="Control+S Meta+S"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              保存
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[56rem] flex-1 px-4 py-5 sm:px-6">
        <section
          className="overflow-hidden rounded-lg border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]"
          aria-label="密码池设置"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-5 py-3">
            <p className="text-xs leading-5 text-text-secondary">
              每行一个密码，也可用中英文逗号或空格分隔；保存后同步至密码锁破解游戏。
            </p>
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="text-text-secondary tabular-nums">
                共{" "}
                <strong className="font-mono font-semibold text-text-base tabular-nums">
                  {totalPasswords}
                </strong>{" "}
                个密码
              </span>
              <span
                className="h-3.5 w-px bg-[var(--ws-color-border-secondary)]"
                aria-hidden="true"
              />
              {emptyLocks.length > 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-[var(--ws-color-error)] tabular-nums">
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  {emptyLocks.length} 项待填写
                </span>
              ) : locksWithCharIssues.length > 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-[var(--ws-color-warning)] tabular-nums">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  {locksWithCharIssues.length} 项字符待修正
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-[var(--ws-color-success)]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  配置完整
                </span>
              )}
            </div>
          </div>

          <div className="divide-y divide-[var(--ws-color-border-secondary)]">
            {LOCK_META.map((lock) => {
              const items = pools[lock.key];
              const count = items.length;
              const isEmpty = count === 0;
              const duplicateCount = count - new Set(items).size;
              const invalid = invalidEntries[lock.key];
              const hasCharIssue = invalid.length > 0;

              return (
                <div
                  key={lock.key}
                  className="grid grid-cols-1 items-start gap-3 px-5 py-4 md:grid-cols-[14.5rem_minmax(0,1fr)] md:gap-6"
                >
                  <div className="flex items-start gap-3 pt-0.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--ws-color-border-secondary)]"
                      style={{ color: lock.color, backgroundColor: lock.bg }}
                      aria-hidden="true"
                    >
                      {lock.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`pool-${lock.key}`}
                          className="text-sm font-semibold text-text-base"
                        >
                          {lock.title}
                        </label>
                        <Badge
                          variant={
                            isEmpty
                              ? "danger"
                              : hasCharIssue
                                ? "warning"
                                : "neutral"
                          }
                          className="font-mono font-normal tabular-nums"
                        >
                          {count} 个
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs leading-5 text-text-secondary">
                        {lock.desc}
                      </p>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <Textarea
                      ref={(el) => {
                        textareaRefs.current[lock.key] = el;
                      }}
                      id={`pool-${lock.key}`}
                      aria-invalid={isEmpty || hasCharIssue}
                      aria-describedby={`pool-${lock.key}-meta`}
                      className={cn(
                        "min-h-24 min-w-0 resize-y font-mono text-sm leading-relaxed",
                        isEmpty &&
                          "border-[var(--ws-color-error)] focus-visible:border-[var(--ws-color-error)] focus-visible:ring-[var(--ws-color-error)]",
                        !isEmpty &&
                          hasCharIssue &&
                          "border-[var(--ws-color-warning)] focus-visible:border-[var(--ws-color-warning)]",
                      )}
                      value={rawInputs[lock.key]}
                      onChange={(e) => updatePool(lock.key, e.target.value)}
                      placeholder={lock.example}
                    />
                    <div
                      id={`pool-${lock.key}-meta`}
                      className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs leading-5"
                    >
                      {isEmpty ? (
                        <span
                          role="alert"
                          className="inline-flex items-center gap-1 font-medium text-[var(--ws-color-error)]"
                        >
                          <AlertCircle
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          请为{lock.title}至少填写 1 个密码
                        </span>
                      ) : hasCharIssue ? (
                        <span
                          role="alert"
                          className="inline-flex flex-wrap items-center gap-1 font-medium text-[var(--ws-color-warning)]"
                        >
                          <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{CHAR_VALIDATION[lock.key].message}</span>
                          <span className="font-mono tabular-nums">
                            {invalid.slice(0, 2).join("、")}
                            {invalid.length > 2
                              ? ` 等 ${invalid.length} 项`
                              : ""}
                          </span>
                        </span>
                      ) : (
                        <span className="text-text-tertiary">
                          {lock.hint}
                          {duplicateCount > 0 && (
                            <span className="ml-2 font-medium text-[var(--ws-color-warning)] tabular-nums">
                              含 {duplicateCount} 个重复项
                            </span>
                          )}
                        </span>
                      )}
                      <span className="font-mono text-text-tertiary">
                        示例：{lock.example}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
};

export default GameConfigPage;
