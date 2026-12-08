import { useMemo, useState, type FC } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  LayoutGrid,
  RefreshCw,
  Search,
  Settings2,
  TriangleAlert,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import programsEmptyUrl from "@/assets/personal-programs/programs-empty.svg";
import {
  ADMIN_ROLES,
  canAccessRoles,
  STAFF_ROLES,
  SUPER_ADMIN_ROLES,
} from "@components/Auth/roleAccess";
import useAuth from "@hooks/useAuth";
import { usePersonalProgramsStatuses } from "@/hooks/queries/usePersonalProgramsQuery";
import {
  PERSONAL_PROGRAMS,
  type PersonalProgramDefinition,
} from "@/features/personal-programs/registry";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import "./PersonalPrograms.css";

interface VisibleProgramItem {
  program: PersonalProgramDefinition;
  isAdminOnlyPreview: boolean;
}

const PersonalProgramsPage: FC = () => {
  const navigate = useNavigate();
  const auth = useAuth();
  const [searchTerm, setSearchTerm] = useState("");
  const {
    statuses,
    publicModes,
    isPending,
    isFetching,
    allFailed,
    partialFailed,
    refetch,
  } = usePersonalProgramsStatuses();

  const isAuthLoading = Boolean(auth.isLoading);
  const showLoading = isPending || isAuthLoading;
  const canManagePrograms =
    auth.isAuthenticated && canAccessRoles(auth.user?.role_code, SUPER_ADMIN_ROLES);
  const canAccessAdminOnly =
    auth.isAuthenticated && canAccessRoles(auth.user?.role_code, ADMIN_ROLES);
  const canAccessStaffOnly =
    auth.isAuthenticated && canAccessRoles(auth.user?.role_code, STAFF_ROLES);

  const visiblePrograms = useMemo<VisibleProgramItem[]>(() => {
    if (showLoading || allFailed) return [];
    const items: VisibleProgramItem[] = [];
    for (const program of PERSONAL_PROGRAMS) {
      const status = statuses[program.id];
      if (status === "enabled") {
        items.push({ program, isAdminOnlyPreview: false });
      } else if (status === "disabled") {
        const policy = program.accessPolicy.whenDisabled;
        const allowed =
          (policy === "staff_only" && canAccessStaffOnly) ||
          (policy === "admin_only" && canAccessAdminOnly);
        if (allowed) {
          items.push({ program, isAdminOnlyPreview: true });
        }
      }
    }
    return items;
  }, [allFailed, canAccessAdminOnly, canAccessStaffOnly, showLoading, statuses]);

  const showSearchToolbar = visiblePrograms.length >= 4;

  const filteredPrograms = useMemo(() => {
    const normalized = searchTerm.trim().toLocaleLowerCase();
    if (!showSearchToolbar || !normalized) return visiblePrograms;
    return visiblePrograms.filter(({ program }) =>
      [
        program.name,
        program.shortName,
        program.code,
        program.summary,
        ...program.capabilities,
        ...program.keywords,
      ].some((field) => field.toLocaleLowerCase().includes(normalized)),
    );
  }, [searchTerm, showSearchToolbar, visiblePrograms]);

  const showErrorState = !showLoading && allFailed;
  const showDirectory = !showLoading && !allFailed && visiblePrograms.length > 0;
  const showEmptyState = !showLoading && !allFailed && visiblePrograms.length === 0;

  return (
    <section aria-labelledby="personal-programs-heading" className="pp-page">
      <div className="pp-shell">
        <header className="pp-header">
          <div className="pp-header-brand">
            <LayoutGrid className="pp-header-icon" aria-hidden="true" />
            <h1 id="personal-programs-heading" className="pp-title">
              个人程序
            </h1>
          </div>
          {canManagePrograms && (
            <Button
              variant="outline"
              className="pp-manage-btn"
              onClick={() => void navigate("/admin/personal-programs")}
            >
              <Settings2 aria-hidden="true" />
              程序管理
            </Button>
          )}
        </header>

        <div className="pp-stage">
          {showLoading ? (
            <div className="pp-list">
              <div
                className="pp-row pp-row--skeleton"
                role="status"
                aria-label="正在加载个人程序"
                aria-busy="true"
              >
                <Skeleton className="pp-skeleton-icon" />
                <div className="pp-row-body">
                  <Skeleton className="pp-skeleton-title" />
                  <Skeleton className="pp-skeleton-desc" />
                </div>
                <div className="pp-row-actions">
                  <Skeleton className="pp-skeleton-btn pp-skeleton-btn--secondary" />
                  <Skeleton className="pp-skeleton-btn pp-skeleton-btn--primary" />
                </div>
              </div>
            </div>
          ) : showDirectory ? (
            <>
              {partialFailed && (
                <div role="alert" className="pp-partial-alert">
                  <span>部分个人程序状态读取失败，暂未完整显示。</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="pp-action-secondary"
                    disabled={isFetching}
                    onClick={() => void refetch()}
                  >
                    <RefreshCw
                      className={isFetching ? "animate-spin" : undefined}
                      aria-hidden="true"
                    />
                    重试
                  </Button>
                </div>
              )}

              {showSearchToolbar && (
                <div className="pp-toolbar">
                  <div className="pp-search-wrap">
                    <Search className="pp-search-icon" aria-hidden="true" />
                    <Input
                      type="search"
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      placeholder="筛选个人程序名称、代号或功能…"
                      aria-label="筛选个人程序"
                      className="pp-search-input"
                    />
                  </div>
                </div>
              )}

              {filteredPrograms.length > 0 ? (
                <ul className="pp-list">
                  {filteredPrograms.map(({ program, isAdminOnlyPreview }) => {
                    const Icon = program.icon;
                    const titleId = `program-${program.id}-title`;
                    const activeMode = publicModes[program.id];
                    const modeOption = !isAdminOnlyPreview && activeMode
                      ? program.publicModes?.find((opt) => opt.value === activeMode)
                      : undefined;
                    return (
                      <li key={program.id} className="pp-list-item">
                        <article
                          aria-labelledby={titleId}
                          className="pp-row"
                          data-tone={program.tone}
                        >
                          <div className="pp-row-icon" aria-hidden="true">
                            <Icon className="pp-row-icon-glyph" />
                          </div>

                          <div className="pp-row-body">
                            <div className="pp-row-head">
                              <h2 id={titleId} className="pp-row-title">
                                {program.name}
                              </h2>
                              <span className="pp-row-code" aria-hidden="true">
                                {program.code}
                              </span>
                              {modeOption && (
                                <span
                                  className={
                                    modeOption.warning
                                      ? "pp-row-status pp-row-status--admin"
                                      : "pp-row-status pp-row-status--mode"
                                  }
                                >
                                  {modeOption.badge}
                                </span>
                              )}
                              {isAdminOnlyPreview && (
                                <span className="pp-row-status pp-row-status--admin">
                                  {program.accessPolicy.disabledBadge}
                                </span>
                              )}
                            </div>
                            <p className="pp-row-desc">{program.summary}</p>
                            <div className="pp-row-tags" aria-hidden="true">
                              {program.capabilities.map((cap) => (
                                <span key={cap} className="pp-row-tag">
                                  {cap}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div className="pp-row-actions">
                            <Button variant="outline" asChild className="pp-action-secondary">
                              <a
                                href={program.route}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <ExternalLink aria-hidden="true" />
                                新标签页打开
                              </a>
                            </Button>
                            <Button
                              variant="default"
                              className="pp-action-primary shadow-none"
                              onClick={() => void navigate(program.route)}
                            >
                              进入应用
                              <ArrowRight aria-hidden="true" />
                            </Button>
                          </div>
                        </article>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="pp-search-empty" role="status">
                  没有匹配“{searchTerm.trim()}”的个人程序
                </div>
              )}

              {visiblePrograms.length <= 2 && (
                <div className="pp-woodland-horizon" aria-hidden="true">
                  <svg
                    className="pp-woodland-svg"
                    viewBox="0 0 960 112"
                    preserveAspectRatio="none"
                    fill="none"
                  >
                    <path
                      d="M0 78 Q180 42 380 72 T760 64 T960 76 L960 112 L0 112 Z"
                      fill="color-mix(in srgb, var(--ws-color-primary-soft) 68%, transparent)"
                    />
                    <path
                      d="M0 90 Q240 62 490 88 T960 80 L960 112 L0 112 Z"
                      fill="color-mix(in srgb, var(--ws-color-primary-soft) 95%, var(--ws-color-surface))"
                    />
                    <g transform="translate(812 52)">
                      <path
                        d="M12 24 C12 16 12 10 12 8"
                        stroke="var(--ws-color-primary)"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      <path
                        d="M12 14 C6 12 4 6 9 4 C12 3 13 9 12 14 Z"
                        fill="color-mix(in srgb, var(--ws-color-primary) 55%, var(--ws-color-surface))"
                      />
                      <path
                        d="M12 11 C17 9 20 4 16 2 C13 1 12 7 12 11 Z"
                        fill="var(--ws-color-primary)"
                      />
                    </g>
                  </svg>
                  <p className="pp-woodland-caption">
                    玉露清岚 · 独立教学应用与教研工具目录
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              {partialFailed && (
                <div role="alert" className="pp-partial-alert mb-4">
                  <span>部分个人程序状态读取失败，暂未完整显示。</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="pp-action-secondary"
                    disabled={isFetching}
                    onClick={() => void refetch()}
                  >
                    <RefreshCw
                      className={isFetching ? "animate-spin" : undefined}
                      aria-hidden="true"
                    />
                    重试
                  </Button>
                </div>
              )}
              <div
                className="pp-state"
                role={showErrorState ? "alert" : "status"}
                aria-live={showErrorState ? "assertive" : "polite"}
              >
                {showErrorState ? (
                  <div className="pp-state-icon pp-state-icon--error" aria-hidden="true">
                    <TriangleAlert className="pp-state-icon-glyph" />
                  </div>
                ) : (
                  <div className="pp-state-art-wrap" aria-hidden="true">
                    <img
                      src={programsEmptyUrl}
                      alt=""
                      aria-hidden="true"
                      className="pp-state-art"
                    />
                  </div>
                )}

                <div className="pp-state-copy">
                  <h2 className="pp-state-title">
                    {showErrorState ? "加载失败" : "暂无已开放的个人程序"}
                  </h2>
                  <p className="pp-state-desc">
                    {showErrorState
                      ? "无法获取个人程序开放状态，请稍后重试。"
                      : showEmptyState && canManagePrograms
                        ? "可在程序管理中开启对外入口。"
                        : "管理员开启后将在此显示。"}
                  </p>
                </div>

                <div className="pp-state-actions">
                  {showErrorState ? (
                    <Button
                      variant="default"
                      className="pp-action-primary shadow-none"
                      disabled={isFetching}
                      onClick={() => void refetch()}
                    >
                      <RefreshCw
                        className={isFetching ? "animate-spin" : undefined}
                        aria-hidden="true"
                      />
                      重试
                    </Button>
                  ) : canManagePrograms ? (
                    <Button
                      variant="outline"
                      className="pp-action-secondary"
                      onClick={() => void navigate("/admin/personal-programs")}
                    >
                      <Settings2 aria-hidden="true" />
                      前往程序管理
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      className="pp-action-secondary"
                      onClick={() => void navigate("/home")}
                    >
                      <ArrowLeft aria-hidden="true" />
                      返回首页
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
};

export default PersonalProgramsPage;
