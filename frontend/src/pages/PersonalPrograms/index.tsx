import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  FileSpreadsheet,
  LayoutGrid,
  RefreshCw,
  Settings2,
  TriangleAlert,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import programsEmptyUrl from "@/assets/personal-programs/programs-empty.svg";
import { canAccessRoles, SUPER_ADMIN_ROLES } from "@components/Auth/roleAccess";
import useAuth from "@hooks/useAuth";
import { xbkPublicConfigApi } from "@services";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import "./PersonalPrograms.css";

const PersonalProgramsPage: React.FC = () => {
  const navigate = useNavigate();
  const auth = useAuth();
  const [xbkEnabled, setXbkEnabled] = useState<boolean | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    void (async () => {
      try {
        const config = await xbkPublicConfigApi.get();
        if (!mounted) return;
        setXbkEnabled(Boolean(config.enabled));
      } catch {
        if (!mounted) return;
        setXbkEnabled(null);
      } finally {
        if (!mounted) return;
        setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [loadAttempt]);

  const canManagePrograms =
    auth.isAuthenticated && canAccessRoles(auth.user?.role_code, SUPER_ADMIN_ROLES);
  const isErrorState = !loading && xbkEnabled === null;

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
          {loading ? (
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
          ) : xbkEnabled ? (
            <>
              <ul className="pp-list">
                <li className="pp-list-item">
                  <article aria-labelledby="program-xbk-title" className="pp-row pp-row--featured">
                    <div className="pp-row-icon" aria-hidden="true">
                      <FileSpreadsheet className="pp-row-icon-glyph" />
                    </div>

                    <div className="pp-row-body">
                      <div className="pp-row-head">
                        <h2 id="program-xbk-title" className="pp-row-title">
                          校本课（XBK）处理系统
                        </h2>
                        <span className="pp-row-code" aria-hidden="true">
                          XBK
                        </span>
                      </div>
                      <p className="pp-row-desc">选课导入、分班统计与导出</p>
                      <div className="pp-row-tags" aria-hidden="true">
                        <span className="pp-row-tag">课表编排</span>
                        <span className="pp-row-tag">选课统计</span>
                        <span className="pp-row-tag">一键归档</span>
                      </div>
                    </div>

                    <div className="pp-row-actions">
                      <Button variant="outline" asChild className="pp-action-secondary">
                        <a href="/xbk" target="_blank" rel="noopener noreferrer">
                          <ExternalLink aria-hidden="true" />
                          新标签页打开
                        </a>
                      </Button>
                      <Button
                        variant="default"
                        className="pp-action-primary shadow-none"
                        onClick={() => void navigate("/xbk")}
                      >
                        进入应用
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    </div>
                  </article>
                </li>
              </ul>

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
                <p className="pp-woodland-caption">玉露清岚 · 更多实用教研工具持续拓展中</p>
              </div>
            </>
          ) : (
            <div
              className="pp-state"
              role={isErrorState ? "alert" : "status"}
              aria-live={isErrorState ? "assertive" : "polite"}
            >
              {isErrorState ? (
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
                  {isErrorState ? "加载失败" : "暂无已开放的个人程序"}
                </h2>
                <p className="pp-state-desc">
                  {isErrorState
                    ? "无法获取个人程序开放状态，请稍后重试。"
                    : canManagePrograms
                      ? "可在程序管理中开启对外入口。"
                      : "管理员开启后将在此显示。"}
                </p>
              </div>

              <div className="pp-state-actions">
                {isErrorState ? (
                  <Button
                    variant="default"
                    className="pp-action-primary shadow-none"
                    onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                  >
                    <RefreshCw aria-hidden="true" />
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
          )}
        </div>
      </div>
    </section>
  );
};

export default PersonalProgramsPage;
