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
            <ul className="pp-list">
              <li className="pp-list-item">
                <article aria-labelledby="program-xbk-title" className="pp-row">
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
