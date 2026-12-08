import React from "react";
import { ArrowLeft, RefreshCw, TriangleAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";
import useAuth from "@hooks/useAuth";
import {
  ADMIN_ROLES,
  canAccessRoles,
  STAFF_ROLES,
  SUPER_ADMIN_ROLES,
} from "@components/Auth/roleAccess";
import { useXbkPublicConfig } from "@/hooks/queries/useXbkQueries";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { XbkPublicLookupView } from "./components/XbkPublicLookupView";
import { XbkWorkbench } from "./components/XbkWorkbench";
import "./Xbk.css";

const XbkPage: React.FC = () => {
  const navigate = useNavigate();
  const auth = useAuth();
  const configQuery = useXbkPublicConfig();

  const isAuthLoading = Boolean(auth.isLoading);
  if (configQuery.isPending || isAuthLoading) {
    return (
      <div className="xbk-page">
        <div className="w-full p-6">
          <div className="space-y-3" role="status" aria-label="正在加载校本课系统">
            <Skeleton className="h-8 w-56" />
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-11 w-full" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (configQuery.isError || !configQuery.data) {
    return (
      <div className="xbk-page">
        <div className="flex w-full items-center justify-center">
          <Card role="alert" className="w-full max-w-xl bg-surface-2 p-8 text-center">
            <div
              className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-md bg-warning-soft text-warning"
              aria-hidden="true"
            >
              <TriangleAlert className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-medium">配置加载失败</h2>
            <p className="mt-2 text-sm text-text-secondary">
              无法获取校本课开放状态，请稍后重试。
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button onClick={() => void configQuery.refetch()}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                重试
              </Button>
              <Button
                variant="outline"
                onClick={() => void navigate("/personal-programs")}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                返回个人程序
              </Button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  const config = configQuery.data;
  const roleCode = auth.user?.role_code;
  const isStaff =
    auth.isAuthenticated && canAccessRoles(roleCode, STAFF_ROLES);
  const canEdit =
    (typeof auth.isAdmin === "function" && auth.isAdmin()) ||
    (auth.isAuthenticated && canAccessRoles(roleCode, ADMIN_ROLES));
  const isSuperAdmin =
    auth.isAuthenticated && canAccessRoles(roleCode, SUPER_ADMIN_ROLES);
  const effectiveStaff = isStaff || canEdit;

  if (effectiveStaff) {
    return (
      <XbkWorkbench
        isStaff
        canEdit={canEdit}
        isSuperAdmin={isSuperAdmin}
        publicConfig={config}
      />
    );
  }

  if (!config.enabled) {
    return (
      <div className="xbk-page">
        <div className="flex w-full items-center justify-center">
          <Card className="w-full max-w-xl bg-surface-2 p-8 text-center">
            <h2 className="text-lg font-medium">暂未开放</h2>
            <p className="mt-2 text-sm text-text-secondary">
              校本课（XBK）当前未对前台开放，请等待教务开启后访问。
            </p>
            <div className="mt-6">
              <Button
                variant="outline"
                onClick={() => void navigate("/personal-programs")}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                返回个人程序
              </Button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (config.public_mode === "full_roster") {
    return (
      <XbkWorkbench
        isStaff={false}
        canEdit={false}
        isSuperAdmin={false}
        publicConfig={config}
      />
    );
  }

  return <XbkPublicLookupView />;
};

export default XbkPage;
