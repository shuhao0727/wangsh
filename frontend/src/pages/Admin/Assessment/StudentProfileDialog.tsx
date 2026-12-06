import React from "react";
import { Loader2, RefreshCw, UserCheck } from "lucide-react";
import EmptyState from "@components/Common/EmptyState";
import {
  AdvancedProfileEmpty,
  AdvancedProfileView,
  BasicProfileView,
} from "@components/ProfileView";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { BasicProfileResponse, StudentProfile } from "@services/assessment";
import type { StudentDialogMeta } from "./statisticsHelpers";

interface StudentProfileDialogProps {
  open: boolean;
  onClose: () => void;
  pageTitle: string;
  studentMeta: StudentDialogMeta | null;
  profileTab: "basic" | "advanced";
  onProfileTabChange: (tab: "basic" | "advanced") => void;
  data: { basic: BasicProfileResponse | null; advanced: StudentProfile | null } | undefined;
  isFetching: boolean;
  isError: boolean;
  onRetry: () => void;
  configAgentId: number | null | undefined;
  generating: boolean;
  onGenerateProfile: () => void;
}

export const StudentProfileDialog: React.FC<StudentProfileDialogProps> = ({
  open,
  onClose,
  pageTitle,
  studentMeta,
  profileTab,
  onProfileTabChange,
  data,
  isFetching,
  isError,
  onRetry,
  configAgentId,
  generating,
  onGenerateProfile,
}) => (
  <Dialog
    open={open}
    onOpenChange={(next) => {
      if (!next) onClose();
    }}
  >
    <DialogContent className="flex max-h-[86vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
      <DialogHeader className="shrink-0 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-6 py-4 pr-12 text-left">
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle className="text-base font-semibold text-text-base">
            学生画像详情
          </DialogTitle>
          {studentMeta?.userName ? (
            <Badge variant="primary" className="gap-1 font-medium">
              <UserCheck className="h-3 w-3" />
              {studentMeta.userName}
            </Badge>
          ) : null}
          {studentMeta?.className ? (
            <Badge variant="neutral" className="font-normal">
              {studentMeta.className}
            </Badge>
          ) : null}
        </div>
        <DialogDescription className="mt-1 text-xs text-text-tertiary">
          {pageTitle} · 切换查看初级测评画像与 AI 三维学习画像
        </DialogDescription>
      </DialogHeader>

      {isFetching && !data ? (
        <div className="flex flex-col items-center justify-center gap-2 py-20 text-sm text-text-tertiary">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span>正在加载学生画像…</span>
        </div>
      ) : isError && !data ? (
        <div className="py-16 text-center text-sm text-text-tertiary">
          <p className="m-0">加载学生画像失败</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
            重试
          </Button>
        </div>
      ) : (
        <Tabs
          value={profileTab}
          onValueChange={(value) => onProfileTabChange(value as "basic" | "advanced")}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-6">
            <TabsList className="h-10 gap-6 border-b-0">
              <TabsTrigger value="basic" className="gap-1.5 text-sm">
                <span>初级画像</span>
                {data?.basic ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="advanced" className="gap-1.5 text-sm">
                <span>三维画像</span>
                {data?.advanced ? (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-indigo)]"
                    aria-hidden="true"
                  />
                ) : null}
              </TabsTrigger>
            </TabsList>

            {profileTab === "advanced" && data?.advanced && configAgentId ? (
              <Button
                size="sm"
                variant="outline"
                disabled={generating}
                onClick={onGenerateProfile}
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                重新生成画像
              </Button>
            ) : null}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            <TabsContent value="basic" className="mt-0">
              {data?.basic ? (
                <div className="pb-2">
                  <BasicProfileView data={data.basic} />
                </div>
              ) : (
                <EmptyState description="暂无初级画像数据" />
              )}
            </TabsContent>

            <TabsContent value="advanced" className="mt-0">
              {data?.advanced ? (
                <div className="pb-1">
                  <AdvancedProfileView profile={data.advanced} compact />
                </div>
              ) : (
                <AdvancedProfileEmpty onGenerate={onGenerateProfile} loading={generating} />
              )}
            </TabsContent>
          </div>
        </Tabs>
      )}
    </DialogContent>
  </Dialog>
);
