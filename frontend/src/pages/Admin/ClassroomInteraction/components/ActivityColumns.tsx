import React from "react";
import type { ColumnDef } from "@tanstack/react-table";
import dayjs from "dayjs";
import {
  BarChart3,
  CircleDot,
  Code,
  Copy,
  ListChecks,
  PenLine,
  Pencil,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { HoverTip } from "@components/Common/HoverTip";
import { cn } from "@/lib/utils";
import type { Activity } from "@services/classroom";
import { ANALYSIS_STATUS_MAP, extractCodeTemplate } from "../utils";

type BadgeVariant = React.ComponentProps<typeof Badge>["variant"];

interface ActivityTypeMeta {
  text: string;
  fullText: string;
  variant: BadgeVariant;
  avatarIcon: React.ReactNode;
  avatarClassName: string;
}

const getActivityTypeMeta = (record: Activity): ActivityTypeMeta => {
  if (record.activity_type === "vote") {
    if (record.allow_multiple) {
      return {
        text: "多选",
        fullText: "多选投票",
        variant: "indigo",
        avatarIcon: <ListChecks className="h-4 w-4" />,
        avatarClassName:
          "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]",
      };
    }
    return {
      text: "单选",
      fullText: "单选投票",
      variant: "info",
      avatarIcon: <CircleDot className="h-4 w-4" />,
      avatarClassName:
        "bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]",
    };
  }

  const hasCodeTemplate = Boolean(extractCodeTemplate(record.options).trim());
  if (hasCodeTemplate) {
    return {
      text: "代码填空",
      fullText: "代码填空题",
      variant: "violet",
      avatarIcon: <Code className="h-4 w-4" />,
      avatarClassName:
        "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]",
    };
  }

  return {
    text: "填空",
    fullText: "填空题",
    variant: "violet",
    avatarIcon: <PenLine className="h-4 w-4" />,
    avatarClassName:
      "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]",
  };
};

const STATUS_MAP: Record<
  Activity["status"],
  {
    label: string;
    variant: BadgeVariant;
    dotClass: string;
    live?: boolean;
  }
> = {
  draft: {
    label: "草稿",
    variant: "warning",
    dotClass: "bg-warning",
  },
  active: {
    label: "进行中",
    variant: "success",
    dotClass: "bg-success",
    live: true,
  },
  ended: {
    label: "已结束",
    variant: "neutral",
    dotClass: "bg-text-tertiary opacity-65",
  },
};

export interface ActivityConfirmRequest {
  title?: string;
  message: string;
  confirmText?: string;
  variant?: "default" | "destructive";
}

export interface ActivityColumnHandlers {
  handleEdit: (record: Activity) => void;
  handleDelete: (record: Activity) => void;
  handleStart: (id: number) => void;
  handleEnd: (id: number) => void;
  handleRestart: (id: number) => void;
  handleDuplicate: (id: number) => void;
  openDetail: (record: Activity) => void;
  onConfirm: (request: ActivityConfirmRequest, onOk: () => void) => void;
}

const ACTION_HOVER_CLASS: Record<
  "primary" | "info" | "indigo" | "success" | "warning" | "danger",
  string
> = {
  primary: "hover:bg-primary-soft hover:text-primary",
  info: "hover:bg-[var(--ws-color-info-soft)] hover:text-[var(--ws-color-info)]",
  indigo:
    "hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]",
  success: "hover:bg-success-soft hover:text-success",
  warning: "hover:bg-warning-soft hover:text-warning",
  danger: "hover:bg-error-soft hover:text-destructive",
};

const rowActionButton = (
  title: string,
  icon: React.ReactNode,
  onClick: () => void,
  tone: keyof typeof ACTION_HOVER_CLASS = "primary",
  disabled = false,
) => (
  <HoverTip title={title}>
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className={cn(
        "h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] p-0 text-text-secondary",
        ACTION_HOVER_CLASS[tone],
      )}
      disabled={disabled}
      onClick={onClick}
      aria-label={title}
      title={title}
    >
      {icon}
    </Button>
  </HoverTip>
);

const statusBadge = (status: Activity["status"]) => {
  const item = STATUS_MAP[status];
  return (
    <Badge
      variant={item.variant}
      className={cn(
        "gap-1.5 whitespace-nowrap",
        status === "ended" ? "font-normal" : "font-medium",
      )}
    >
      {item.live ? (
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-55" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
        </span>
      ) : (
        <span
          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", item.dotClass)}
          aria-hidden="true"
        />
      )}
      {item.label}
    </Badge>
  );
};

const analysisBadge = (analysisStatus?: string | null) => {
  if (!analysisStatus) {
    return <span className="font-mono text-xs text-text-tertiary">—</span>;
  }
  const info = ANALYSIS_STATUS_MAP[analysisStatus] || {
    variant: "neutral" as const,
    text: analysisStatus,
  };
  return (
    <Badge
      variant={info.variant}
      className={cn(
        "whitespace-nowrap",
        analysisStatus === "pending" || analysisStatus === "not_applicable"
          ? "font-normal"
          : "font-medium",
      )}
    >
      {info.text}
    </Badge>
  );
};

export const getActivityColumns = (
  handlers: ActivityColumnHandlers,
): ColumnDef<Activity>[] => {
  const {
    handleEdit,
    handleDelete,
    handleStart,
    handleEnd,
    handleRestart,
    handleDuplicate,
    openDetail,
    onConfirm,
  } = handlers;

  return [
    {
      id: "select",
      header: ({ table }) => (
        <Checkbox
          checked={
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() ? "indeterminate" : false)
          }
          onCheckedChange={(checked) =>
            table.toggleAllPageRowsSelected(checked === true)
          }
          aria-label="全选当前页活动"
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(checked) => row.toggleSelected(checked === true)}
          aria-label={`选择活动 ${row.original.title}`}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 40,
      meta: {
        headerClassName: "w-10",
        cellClassName: "w-10 align-middle",
      },
    },
    {
      id: "title",
      header: "活动",
      accessorKey: "title",
      size: 260,
      meta: {
        headerClassName: "min-w-52",
        cellClassName: "min-w-52 max-w-[20rem] xl:max-w-[28rem] align-middle",
      },
      cell: ({ row }) => {
        const record = row.original;
        const typeMeta = getActivityTypeMeta(record);
        const classNameText = record.class_name?.trim();
        return (
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "grid h-8 w-8 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] ring-1 ring-inset ring-[var(--ws-color-border-secondary)]",
                typeMeta.avatarClassName,
              )}
              aria-hidden="true"
            >
              {typeMeta.avatarIcon}
            </div>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                title={record.title}
                onClick={() => openDetail(record)}
                className="block max-w-full truncate bg-transparent p-0 text-left text-base font-medium leading-5 text-text-base transition-colors hover:text-primary focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {record.title}
              </button>
              <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs leading-4 text-text-tertiary">
                <span className="font-mono tabular-nums">#{record.id}</span>
                {classNameText ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate" title={classNameText}>
                      {classNameText}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      id: "type",
      header: "题型",
      size: 100,
      meta: {
        headerClassName: "w-24 whitespace-nowrap",
        cellClassName: "w-24 align-middle whitespace-nowrap",
      },
      cell: ({ row }) => {
        const typeMeta = getActivityTypeMeta(row.original);
        return (
          <Badge
            variant={typeMeta.variant}
            title={typeMeta.fullText}
            className="whitespace-nowrap font-medium"
          >
            {typeMeta.text}
          </Badge>
        );
      },
    },
    {
      id: "status",
      header: "状态",
      size: 108,
      meta: {
        headerClassName: "w-28 whitespace-nowrap",
        cellClassName: "w-28 align-middle whitespace-nowrap",
      },
      cell: ({ row }) => statusBadge(row.original.status),
    },
    {
      id: "analysis",
      header: "AI 分析",
      size: 96,
      meta: {
        headerClassName: "w-24 whitespace-nowrap",
        cellClassName: "w-24 align-middle whitespace-nowrap",
      },
      cell: ({ row }) => analysisBadge(row.original.analysis_status),
    },
    {
      id: "time_limit",
      header: "时限",
      size: 80,
      meta: {
        headerClassName: "w-20 whitespace-nowrap",
        cellClassName: "w-20 align-middle whitespace-nowrap",
      },
      cell: ({ row }) =>
        row.original.time_limit > 0 ? (
          <span className="whitespace-nowrap font-mono text-xs tabular-nums text-text-secondary">
            {row.original.time_limit}s
          </span>
        ) : (
          <span className="whitespace-nowrap text-xs text-text-tertiary">
            无限
          </span>
        ),
    },
    {
      id: "response_count",
      header: () => <div className="text-center">参与</div>,
      size: 76,
      meta: {
        headerClassName: "w-20 text-center whitespace-nowrap",
        cellClassName: "w-20 text-center align-middle whitespace-nowrap",
      },
      cell: ({ row }) => {
        const count = row.original.response_count ?? 0;
        return (
          <span
            className={cn(
              "whitespace-nowrap font-mono text-sm tabular-nums",
              count > 0 ? "font-semibold text-primary" : "text-text-tertiary",
            )}
          >
            {count.toLocaleString("zh-CN")}
          </span>
        );
      },
    },
    {
      id: "created_at",
      header: "创建时间",
      accessorKey: "created_at",
      size: 104,
      meta: {
        headerClassName: "w-28 whitespace-nowrap",
        cellClassName: "w-28 align-middle whitespace-nowrap",
      },
      cell: ({ row }) => {
        const created = row.original.created_at
          ? dayjs(row.original.created_at)
          : null;
        return created?.isValid() ? (
          <time
            dateTime={row.original.created_at}
            title={created.format("YYYY-MM-DD HH:mm")}
            className="whitespace-nowrap font-mono text-xs tabular-nums text-text-secondary"
          >
            {created.format("YYYY-MM-DD")}
          </time>
        ) : (
          <span className="font-mono text-xs text-text-tertiary">—</span>
        );
      },
    },
    {
      id: "actions",
      header: () => <div className="text-right">操作</div>,
      size: 168,
      meta: {
        headerClassName: "w-44 text-right whitespace-nowrap",
        cellClassName: "w-44 text-right align-middle whitespace-nowrap",
      },
      cell: ({ row }) => {
        const record = row.original;
        const isDraft = record.status === "draft";
        const isActive = record.status === "active";
        const isEnded = record.status === "ended";
        return (
          <div className="inline-flex items-center justify-end gap-0.5 whitespace-nowrap opacity-80 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
            {rowActionButton(
              "查看详情",
              <BarChart3 className="h-3.5 w-3.5" />,
              () => openDetail(record),
              "info",
            )}
            {!isActive
              ? rowActionButton(
                  "编辑",
                  <Pencil className="h-3.5 w-3.5" />,
                  () => handleEdit(record),
                  "indigo",
                )
              : null}
            {isDraft
              ? rowActionButton(
                  "开始活动",
                  <Play className="h-3.5 w-3.5" />,
                  () => {
                    onConfirm(
                      {
                        title: "开始活动",
                        message: `确认开始活动「${record.title}」？开始后对应班级学生即可参与作答。`,
                        confirmText: "开始",
                        variant: "default",
                      },
                      () => {
                        handleStart(record.id);
                      },
                    );
                  },
                  "success",
                )
              : null}
            {isActive
              ? rowActionButton(
                  "结束活动",
                  <Square className="h-3.5 w-3.5" />,
                  () => {
                    onConfirm(
                      {
                        title: "结束活动",
                        message: `确认结束活动「${record.title}」？结束后学生将无法继续提交。`,
                        confirmText: "结束",
                        variant: "destructive",
                      },
                      () => {
                        handleEnd(record.id);
                      },
                    );
                  },
                  "danger",
                )
              : null}
            {isEnded
              ? rowActionButton(
                  "重新开始",
                  <RotateCcw className="h-3.5 w-3.5" />,
                  () => {
                    onConfirm(
                      {
                        title: "重新开始活动",
                        message: `重新开始「${record.title}」将清除所有答题记录，确认继续？`,
                        confirmText: "重新开始",
                        variant: "destructive",
                      },
                      () => {
                        handleRestart(record.id);
                      },
                    );
                  },
                  "warning",
                )
              : null}
            {isEnded
              ? rowActionButton(
                  "复制为新草稿",
                  <Copy className="h-3.5 w-3.5" />,
                  () => {
                    handleDuplicate(record.id);
                  },
                  "primary",
                )
              : null}
            {!isActive
              ? rowActionButton(
                  "删除",
                  <Trash2 className="h-3.5 w-3.5" />,
                  () => {
                    onConfirm(
                      {
                        title: "确认删除活动",
                        message: `确定要删除活动「${record.title}」吗？此操作不可恢复。`,
                        confirmText: "删除",
                        variant: "destructive",
                      },
                      () => {
                        handleDelete(record);
                      },
                    );
                  },
                  "danger",
                )
              : null}
          </div>
        );
      },
    },
  ];
};
