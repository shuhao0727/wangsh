import { useCallback, useRef, useState, type FC } from "react";
import {
  ExternalLink,
  EyeOff,
  LayoutGrid,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { AdminPage } from "@/components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  PERSONAL_PROGRAMS,
  type PersonalProgramDefinition,
} from "@/features/personal-programs/registry";
import {
  usePersonalProgramsNavStatus,
  usePersonalProgramsStatuses,
  useTogglePersonalProgram,
} from "@/hooks/queries/usePersonalProgramsQuery";
import { showMessage } from "@/lib/toast";
import type { XbkPublicMode } from "@/services/xbk/publicConfig";

const AdminPersonalPrograms: FC = () => {
  const {
    statuses,
    publicModes,
    totalCount,
    enabledCount,
    disabledCount,
    errorCount,
    allFailed,
    isPending,
    isFetching,
    refetch,
  } = usePersonalProgramsStatuses();
  const { navHidden } = usePersonalProgramsNavStatus();
  const toggleMutation = useTogglePersonalProgram();
  const [savingIds, setSavingIds] = useState<Set<string>>(() => new Set());
  const savingIdsRef = useRef<Set<string>>(new Set());
  const [pendingFullRosterProgram, setPendingFullRosterProgram] =
    useState<PersonalProgramDefinition | null>(null);

  const runProgramUpdate = useCallback(
    async (
      program: PersonalProgramDefinition,
      patch: { enabled: boolean; publicMode?: XbkPublicMode },
      successMessage: string,
    ) => {
      const currentStatus = statuses[program.id];
      if (
        isPending ||
        !currentStatus ||
        currentStatus === "error" ||
        savingIdsRef.current.has(program.id)
      ) {
        return;
      }

      savingIdsRef.current.add(program.id);
      setSavingIds(new Set(savingIdsRef.current));

      try {
        await toggleMutation.mutateAsync({
          program,
          enabled: patch.enabled,
          publicMode: patch.publicMode,
        });
        showMessage.success(successMessage);
      } catch {
        showMessage.error("更新失败，请确认已登录超级管理员账号");
      } finally {
        savingIdsRef.current.delete(program.id);
        setSavingIds(new Set(savingIdsRef.current));
      }
    },
    [isPending, statuses, toggleMutation],
  );

  const handleToggle = useCallback(
    async (program: PersonalProgramDefinition, nextEnabled: boolean) => {
      const preservedMode = publicModes[program.id];
      const closedNote =
        program.accessPolicy.whenDisabled === "staff_only"
          ? "仅教职工与管理员可见"
          : "仅管理员可维护";
      await runProgramUpdate(
        program,
        {
          enabled: nextEnabled,
          ...(preservedMode ? { publicMode: preservedMode } : {}),
        },
        nextEnabled
          ? `已开启前台 ${program.shortName} 入口`
          : `已关闭前台 ${program.shortName} 入口（${closedNote}）`,
      );
    },
    [publicModes, runProgramUpdate],
  );

  const handleModeChange = useCallback(
    async (program: PersonalProgramDefinition, nextMode: XbkPublicMode) => {
      const modeOption = program.publicModes?.find((opt) => opt.value === nextMode);
      await runProgramUpdate(
        program,
        { enabled: true, publicMode: nextMode },
        `已切换 ${program.shortName} 为「${modeOption?.badge ?? nextMode}」模式`,
      );
    },
    [runProgramUpdate],
  );

  const isRefreshDisabled = isFetching || savingIds.size > 0;

  return (
    <AdminPage>
      <div className="flex min-w-0 flex-1 flex-col" aria-label="个人程序入口管理">
        {/* C1 去卡片一体化顶部摘要条 */}
        <div className="ws-c1-stat-inline">
          <span className="ws-c1-stat-chip items-center!">
            <span
              className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary"
              aria-hidden="true"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </span>
            <span>个人程序</span>
            <strong className="text-primary!">{totalCount}</strong>
          </span>

          <span className="ws-c1-stat-chip items-center!">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isPending
                  ? "bg-[var(--ws-color-border-strong)]"
                  : allFailed
                    ? "bg-warning"
                    : enabledCount > 0
                      ? "bg-success"
                      : "bg-[var(--ws-color-border-strong)]"
              }`}
              aria-hidden="true"
            />
            <span>已对外开放</span>
            <strong
              className={`font-sans! ${
                isPending
                  ? "text-text-secondary!"
                  : allFailed
                    ? "text-warning!"
                    : enabledCount > 0
                      ? "text-success!"
                      : "text-text-secondary!"
              }`}
            >
              {isPending ? "读取中" : allFailed ? "状态未知" : `${enabledCount} 个`}
            </strong>
          </span>

          {!isPending && !allFailed && (
            <span className="ws-c1-stat-chip items-center!">
              <span
                className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-border-strong)]"
                aria-hidden="true"
              />
              <span>未对外开放</span>
              <strong className="font-sans! text-text-secondary!">
                {disabledCount} 个
              </strong>
            </span>
          )}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-[var(--ws-control-height-sm)]"
              disabled={isRefreshDisabled}
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              刷新
            </Button>
          </div>
        </div>

        {navHidden && (
          <div
            role="status"
            className="mb-3.5 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--ws-color-border)] bg-warning-soft px-4 py-2.5 text-sm text-text-base"
          >
            <span className="inline-flex items-center gap-2">
              <EyeOff className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              「个人程序」前台顶栏与首页入口当前处于隐藏状态，访客暂无法从首页进入目录。
            </span>
            <Button variant="outline" size="sm" className="h-[var(--ws-control-height-sm)]" asChild>
              <Link to="/admin/system">前往系统设置</Link>
            </Button>
          </div>
        )}

        {!isPending && errorCount > 0 && (
          <div
            role="alert"
            className="mb-3.5 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--ws-color-border)] bg-warning-soft px-4 py-2.5 text-sm text-text-base"
          >
            <span>无法读取部分或全部个人程序开放状态，受影响条目暂不可切换。</span>
            <Button
              variant="outline"
              size="sm"
              className="h-[var(--ws-control-height-sm)]"
              disabled={isRefreshDisabled}
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              重试
            </Button>
          </div>
        )}

        {isPending ? (
          <ul
            aria-label="正在加载个人程序配置"
            aria-busy="true"
            className="divide-y divide-[var(--ws-color-border-secondary)] border-b border-[var(--ws-color-border-secondary)]"
          >
            {PERSONAL_PROGRAMS.map((program) => (
              <li
                key={program.id}
                className="flex items-center justify-between gap-4 px-2 py-4"
              >
                <div className="flex min-w-0 items-start gap-3.5">
                  <Skeleton className="h-9 w-9 shrink-0 rounded-[var(--ws-radius-sm)]" />
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3.5 w-72 max-w-full" />
                    <Skeleton className="h-3.5 w-56 max-w-full" />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Skeleton className="h-6 w-20" />
                  <Skeleton className="h-8 w-16" />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="divide-y divide-[var(--ws-color-border-secondary)] border-b border-[var(--ws-color-border-secondary)]">
            {PERSONAL_PROGRAMS.map((program) => {
              const Icon = program.icon;
              const status = statuses[program.id];
              const activeMode = publicModes[program.id] ?? program.publicModes?.[0]?.value;
              const activeModeOption = program.publicModes?.find(
                (opt) => opt.value === activeMode,
              );
              const isSavingRow = savingIds.has(program.id);
              const isEnabled = status === "enabled";
              const isUnknown = !status || status === "error";
              const isSwitchDisabled = isSavingRow || isUnknown;
              const showAnonymousWarning =
                isEnabled &&
                program.accessPolicy.whenEnabled === "anonymous" &&
                (!program.publicModes || Boolean(activeModeOption?.warning));
              const disabledStatusLabel =
                program.accessPolicy.whenDisabled === "staff_only"
                  ? "仅教职工/管理员"
                  : "仅管理员";

              return (
                <li
                  key={program.id}
                  className="flex items-center justify-between gap-4 px-2 py-4 transition-colors duration-150 hover:bg-[var(--ws-color-hover-bg)]"
                >
                  <div className="flex min-w-0 items-start gap-3.5">
                    <div
                      className="mt-0.5 grid h-9 w-9 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] bg-primary-soft text-primary ring-1 ring-inset ring-[var(--ws-color-border-secondary)]"
                      aria-hidden="true"
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-medium text-text-base">
                          {program.shortName}
                        </h2>
                        <code className="rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-mono text-xs text-text-tertiary">
                          {program.route}
                        </code>
                        <span className="font-mono text-xs text-text-tertiary">
                          {program.code}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                        {program.summary}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {program.capabilities.map((cap) => (
                          <span
                            key={cap}
                            className="inline-flex h-6 items-center rounded-sm bg-[var(--ws-color-surface-2)] px-2 text-xs text-text-secondary"
                          >
                            {cap}
                          </span>
                        ))}
                      </div>

                      {isEnabled && program.publicModes && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <span className="text-xs text-text-tertiary">公开访问模式：</span>
                          <div
                            role="radiogroup"
                            aria-label={`${program.shortName}公开访问模式`}
                            className="inline-flex flex-wrap gap-1.5"
                          >
                            {program.publicModes.map((option) => {
                              const selected = activeMode === option.value;
                              return (
                                <button
                                  key={option.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  disabled={isSwitchDisabled}
                                  onClick={() => {
                                    if (!selected) {
                                      if (option.warning) {
                                        setPendingFullRosterProgram(program);
                                      } else {
                                        void handleModeChange(program, option.value);
                                      }
                                    }
                                  }}
                                  className={`inline-flex h-7 items-center rounded-sm border px-2.5 text-xs transition-colors ${
                                    selected
                                      ? option.warning
                                        ? "border-[color-mix(in_srgb,var(--ws-color-warning)_45%,transparent)] bg-warning-soft font-medium text-warning"
                                        : "border-[color-mix(in_srgb,var(--ws-color-primary)_45%,transparent)] bg-primary-soft font-medium text-primary"
                                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:bg-[var(--ws-color-surface-2)]"
                                  }`}
                                >
                                  {option.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <p
                        className={`mt-2 flex items-start gap-1.5 text-xs leading-relaxed ${
                          showAnonymousWarning ? "text-warning" : "text-text-secondary"
                        }`}
                      >
                        {showAnonymousWarning ? (
                          <ShieldAlert
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <ShieldCheck
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                        )}
                        <span>
                          {isEnabled && activeModeOption
                            ? activeModeOption.description
                            : program.accessPolicy.privacyNotice}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-4">
                    <div className="flex items-center gap-2">
                      <Switch
                        aria-label={`${program.shortName}前台开放状态`}
                        checked={isEnabled}
                        disabled={isSwitchDisabled}
                        onCheckedChange={(checked) => void handleToggle(program, checked)}
                      />
                      <span
                        className={
                          isEnabled
                            ? "min-w-[5.5rem] text-xs font-medium text-primary"
                            : "min-w-[5.5rem] text-xs text-text-tertiary"
                        }
                      >
                        {isUnknown
                          ? "未知"
                          : isEnabled
                            ? activeModeOption
                              ? `开放·${activeModeOption.badge}`
                              : "对外开放"
                            : disabledStatusLabel}
                      </span>
                    </div>
                    <span
                      className="h-4 w-px bg-[var(--ws-color-border-secondary)]"
                      aria-hidden="true"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-[var(--ws-control-height-sm)]"
                      asChild
                    >
                      <a href={program.route} target="_blank" rel="noopener noreferrer">
                        打开
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={pendingFullRosterProgram !== null}
        onOpenChange={(open) => {
          if (!open) setPendingFullRosterProgram(null);
        }}
        title="确认切换为「全表公开」？"
        description="切换后，未登录访客将可以只读浏览全校学生姓名、班级与选课总表。若仅需学生查课，建议保持「自助查课」模式。"
        confirmText="确认切换为全表公开"
        variant="destructive"
        onConfirm={() => {
          const target = pendingFullRosterProgram;
          setPendingFullRosterProgram(null);
          if (target) {
            void handleModeChange(target, "full_roster");
          }
        }}
      />
    </AdminPage>
  );
};

export default AdminPersonalPrograms;
