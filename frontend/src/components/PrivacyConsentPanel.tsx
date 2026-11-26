import React, { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { Check, Clock, Loader2, RefreshCw, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { ConfirmDialog } from "@/components/Common/ConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { showMessage } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { privacyApi, type ConsentState, type ConsentType } from "@services/privacy";

const CONSENT_LABELS: Record<ConsentType, { title: string; description: string }> = {
  AI_USAGE: {
    title: "AI 对话与智能体服务",
    description: "允许平台处理我在 AI 智能体中的输入与输出，用于对话、分析和相关课堂功能。",
  },
  DATA_ANALYSIS: {
    title: "学习数据分析",
    description: "允许平台在课堂分析中使用我的提问记录。拒绝不影响基本浏览和学习功能。",
  },
};

const SKELETON_ROWS = [0, 1] as const;

const getStatusMeta = (consented: boolean | null) => {
  if (consented === true) {
    return {
      variant: "success" as const,
      dotClass: "bg-success",
      text: "当前：已同意",
    };
  }
  if (consented === false) {
    return {
      variant: "warning" as const,
      dotClass: "bg-warning",
      text: "当前：已撤回",
    };
  }
  return {
    variant: "neutral" as const,
    dotClass: "bg-[var(--ws-color-text-tertiary)]",
    text: "当前：未记录",
  };
};

const formatAuditTime = (value: string | null): string | null => {
  if (!value) return null;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format("YYYY-MM-DD HH:mm") : null;
};

const PrivacyConsentPanel: React.FC = () => {
  const [items, setItems] = useState<ConsentState[]>([]);
  const [draft, setDraft] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<ConsentType | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [pendingWithdraw, setPendingWithdraw] = useState<ConsentType | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    setSaveError("");
    try {
      const data = await privacyApi.list();
      if (!mountedRef.current) return;
      setItems(data);
      setDraft(Object.fromEntries(data.map((item) => [item.consent_type, item.consented === true])));
    } catch {
      if (!mountedRef.current) return;
      setLoadError("同意状态加载失败，请稍后重试。");
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (consentType: ConsentType, consented: boolean) => {
    setBusy(consentType);
    setSaveError("");
    try {
      const updated = consented
        ? await privacyApi.update(consentType, true)
        : await privacyApi.withdraw(consentType);
      if (!mountedRef.current) return;
      setItems((current) =>
        current.map((item) => (item.consent_type === consentType ? updated : item)),
      );
      setDraft((current) => ({ ...current, [consentType]: updated.consented === true }));
      showMessage.success(consented ? "已记录同意" : "已撤回同意");
    } catch {
      if (!mountedRef.current) return;
      setSaveError("同意状态保存失败，请稍后重试。");
    } finally {
      if (mountedRef.current) {
        setBusy(null);
      }
    }
  };

  const handleSaveClick = (item: ConsentState, nextConsented: boolean) => {
    if (item.consented === true && !nextConsented) {
      setPendingWithdraw(item.consent_type);
      return;
    }
    void save(item.consent_type, nextConsented);
  };

  const handleConfirmWithdraw = async () => {
    if (!pendingWithdraw) return;
    const target = pendingWithdraw;
    await save(target, false);
    if (mountedRef.current) {
      setPendingWithdraw(null);
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="正在加载同意状态"
        className="divide-y divide-[var(--ws-color-border-secondary)]"
      >
        <span className="sr-only">正在加载同意状态…</span>
        {SKELETON_ROWS.map((row) => (
          <div
            key={row}
            className="flex flex-col gap-3.5 px-[var(--ws-space-4)] py-5 sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:px-7"
          >
            <div className="flex min-w-0 flex-1 items-start gap-3.5">
              <Skeleton className="mt-0.5 h-[1.15rem] w-[1.15rem] shrink-0 rounded-[calc(var(--ws-radius-sm)/2)]" />
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Skeleton className="h-5 w-40 rounded-sm" />
                  <Skeleton className="h-5 w-24 rounded-full" />
                </div>
                <Skeleton className="h-4 w-full max-w-[34rem] rounded-sm" />
                <div className="flex items-center gap-2 pt-0.5">
                  <Skeleton className="h-3.5 w-3.5 rounded-full" />
                  <Skeleton className="h-3.5 w-56 rounded-sm" />
                </div>
              </div>
            </div>
            <Skeleton className="h-[var(--ws-control-height)] w-24 shrink-0 self-end rounded-sm sm:mt-0.5 sm:self-start" />
          </div>
        ))}
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className="flex flex-col items-center justify-center gap-4 px-[var(--ws-space-4)] py-10 text-center sm:px-7 sm:py-12"
      >
        <div
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-md border border-[color-mix(in_srgb,var(--ws-color-error)_22%,transparent)] bg-error-soft text-error"
        >
          <TriangleAlert className="h-5 w-5" />
        </div>
        <div className="max-w-md space-y-1">
          <p className="m-0 text-base font-semibold text-text-base">无法加载隐私授权记录</p>
          <p className="m-0 text-sm leading-6 text-text-secondary">{loadError}</p>
        </div>
        <Button variant="outline" onClick={() => void load()}>
          <RefreshCw aria-hidden="true" />
          重试
        </Button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div
        role="status"
        className="flex flex-col items-center justify-center gap-3 px-[var(--ws-space-4)] py-10 text-center sm:px-7 sm:py-12"
      >
        <div
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-md border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-text-tertiary"
        >
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <p className="m-0 text-base font-medium text-text-base">暂无可配置的授权项</p>
          <p className="m-0 text-sm text-text-secondary">
            当前账号没有需要单独管理的数据处理授权。
          </p>
        </div>
      </div>
    );
  }

  const pendingWithdrawLabel = pendingWithdraw
    ? (CONSENT_LABELS[pendingWithdraw] ?? { title: pendingWithdraw, description: "" })
    : null;

  return (
    <div>
      {saveError ? (
        <div
          role="alert"
          aria-live="assertive"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--ws-color-error)_22%,transparent)] bg-error-soft px-[var(--ws-space-4)] py-2.5 text-sm text-error sm:px-7"
        >
          <span className="flex min-w-0 items-center gap-2">
            <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="leading-5">{saveError}</span>
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="text-error hover:bg-[color-mix(in_srgb,var(--ws-color-error)_12%,transparent)] hover:text-error"
            onClick={() => setSaveError("")}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            关闭
          </Button>
        </div>
      ) : null}

      <ul className="m-0 list-none divide-y divide-[var(--ws-color-border-secondary)] p-0">
        {items.map((item) => {
          const label = CONSENT_LABELS[item.consent_type] ?? {
            title: item.consent_type,
            description: "",
          };
          const checked = draft[item.consent_type] === true;
          const initialChecked = item.consented === true;
          const isDirty = checked !== initialChecked;
          const isUnchanged = item.consented !== null && checked === item.consented;
          const isWithdrawing = item.consented === true && !checked;
          const isGranting = isDirty && checked;
          const isSavingThis = busy === item.consent_type;
          const statusMeta = getStatusMeta(item.consented);
          const consentedTime = formatAuditTime(item.consented_at);
          const updatedTime = formatAuditTime(item.updated_at);
          const checkboxId = `privacy-consent-${item.consent_type}`;
          const descId = `${checkboxId}-desc`;

          return (
            <li
              key={item.consent_type}
              data-dirty={isDirty ? "true" : "false"}
              className={cn(
                "relative px-[var(--ws-space-4)] py-5 transition-colors duration-150 sm:px-7",
                isGranting &&
                  "bg-[color-mix(in_srgb,var(--ws-color-primary)_4%,var(--ws-color-surface))] hover:bg-[color-mix(in_srgb,var(--ws-color-primary)_6%,var(--ws-color-surface))] before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-[var(--ws-border-accent-width)] before:bg-primary before:content-['']",
                isWithdrawing &&
                  "bg-[color-mix(in_srgb,var(--ws-color-warning)_5%,var(--ws-color-surface))] hover:bg-[color-mix(in_srgb,var(--ws-color-warning)_7%,var(--ws-color-surface))] before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-[var(--ws-border-accent-width)] before:bg-warning before:content-['']",
                !isDirty && "bg-surface hover:bg-[var(--ws-table-row-hover)]",
              )}
            >
              <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                <div className="flex min-w-0 flex-1 items-start gap-3.5">
                  <span className="relative mt-0.5 inline-flex h-[1.15rem] w-[1.15rem] shrink-0 items-center justify-center">
                    <input
                      id={checkboxId}
                      type="checkbox"
                      className={cn(
                        "peer h-full w-full cursor-pointer appearance-none rounded-[calc(var(--ws-radius-sm)/2)] border bg-surface transition-colors duration-150",
                        "border-[var(--ws-color-border-strong)] hover:border-primary",
                        "checked:border-primary checked:bg-primary",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-focus-ring)] focus-visible:ring-offset-2",
                        "disabled:cursor-not-allowed disabled:opacity-50",
                        isWithdrawing && "border-warning hover:border-warning",
                      )}
                      checked={checked}
                      disabled={busy !== null}
                      aria-describedby={label.description ? descId : undefined}
                      onChange={(event) => {
                        setSaveError("");
                        setDraft((current) => ({
                          ...current,
                          [item.consent_type]: event.target.checked,
                        }));
                      }}
                    />
                    <Check
                      aria-hidden="true"
                      className="pointer-events-none absolute h-3 w-3 text-primary-foreground opacity-0 transition-opacity duration-150 peer-checked:opacity-100"
                      strokeWidth={2.75}
                    />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <label
                        htmlFor={checkboxId}
                        className={cn(
                          "text-base font-semibold leading-snug text-text-base",
                          busy !== null ? "cursor-not-allowed opacity-70" : "cursor-pointer",
                        )}
                      >
                        {label.title}
                      </label>
                      <Badge variant={statusMeta.variant} className="gap-1.5 font-medium">
                        <span
                          aria-hidden="true"
                          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", statusMeta.dotClass)}
                        />
                        <span>{statusMeta.text}</span>
                      </Badge>
                      {isGranting ? (
                        <Badge variant="primary" className="font-medium">
                          待保存
                        </Badge>
                      ) : null}
                      {isWithdrawing ? (
                        <Badge variant="warning" className="font-medium">
                          待保存 · 拟撤回
                        </Badge>
                      ) : null}
                    </div>

                    {label.description ? (
                      <p
                        id={descId}
                        className="mt-1.5 mb-0 max-w-[42rem] text-sm leading-6 text-text-secondary"
                      >
                        {label.description}
                      </p>
                    ) : null}

                    <div className="mt-2.5 flex items-start gap-1.5 text-xs leading-5 text-text-tertiary">
                      <Clock
                        className="mt-[0.1875rem] h-3.5 w-3.5 shrink-0 text-text-tertiary"
                        aria-hidden="true"
                      />
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        {consentedTime || updatedTime ? (
                          <>
                            {consentedTime ? (
                              <span>
                                {item.consented === false ? "撤回时间：" : "授权时间："}
                                <time
                                  dateTime={item.consented_at ?? undefined}
                                  className="font-mono tabular-nums text-text-secondary"
                                >
                                  {consentedTime}
                                </time>
                              </span>
                            ) : null}
                            {consentedTime && updatedTime ? (
                              <span
                                aria-hidden="true"
                                className="select-none text-[var(--ws-color-border-strong)]"
                              >
                                ·
                              </span>
                            ) : null}
                            {updatedTime ? (
                              <span>
                                最近更新：
                                <time
                                  dateTime={item.updated_at ?? undefined}
                                  className="font-mono tabular-nums text-text-secondary"
                                >
                                  {updatedTime}
                                </time>
                              </span>
                            ) : null}
                          </>
                        ) : (
                          <span>尚未产生操作记录</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-end sm:pt-0.5">
                  <Button
                    variant={isGranting ? "default" : "outline"}
                    className={cn(
                      "min-w-24 shadow-none",
                      isGranting &&
                        "bg-none bg-primary text-primary-foreground hover:bg-primary-hover hover:brightness-100 active:bg-primary-active active:brightness-100",
                      isUnchanged &&
                        "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-text-tertiary",
                      !isDirty &&
                        !isUnchanged &&
                        "border-[var(--ws-color-border)] bg-surface text-text-secondary hover:border-[var(--ws-color-border-strong)] hover:bg-primary-soft hover:text-primary",
                      isWithdrawing &&
                        "border-[color-mix(in_srgb,var(--ws-color-warning)_55%,transparent)] bg-warning-soft text-warning hover:border-warning hover:bg-[color-mix(in_srgb,var(--ws-color-warning)_16%,transparent)] hover:text-warning",
                    )}
                    disabled={busy !== null || isUnchanged}
                    aria-busy={isSavingThis || undefined}
                    onClick={() => handleSaveClick(item, checked)}
                  >
                    {isSavingThis ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        保存中…
                      </>
                    ) : (
                      "保存"
                    )}
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmDialog
        open={pendingWithdraw !== null}
        onOpenChange={(open) => {
          if (!open && busy === null) setPendingWithdraw(null);
        }}
        title="确认撤回该项数据授权？"
        description="撤回仅停止后续对应数据处理，不会删除已有历史记录；之后你可随时重新开启授权。"
        confirmText="确认撤回"
        cancelText="取消"
        variant="destructive"
        loading={pendingWithdraw !== null && busy === pendingWithdraw}
        onConfirm={handleConfirmWithdraw}
      >
        {pendingWithdrawLabel ? (
          <div className="space-y-1 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] px-3.5 py-3">
            <div className="text-xs text-text-tertiary">待撤回授权项</div>
            <div className="text-sm font-semibold text-text-base">
              {pendingWithdrawLabel.title}
            </div>
            {pendingWithdrawLabel.description ? (
              <p className="m-0 text-xs leading-5 text-text-secondary">
                {pendingWithdrawLabel.description}
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
};

export default PrivacyConsentPanel;
