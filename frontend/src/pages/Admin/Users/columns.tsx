/**
 * 用户管理表格列配置
 */

import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Eye, Pencil, Trash2 } from "lucide-react";
import dayjs from "dayjs";
import { cn } from "@/lib/utils";
import { formatUserSecondaryId, getRoleMeta, getUserInitial } from "./data";
import type { User, ColumnConfigProps } from "./types";

export const getUserColumns = (props: ColumnConfigProps): ColumnDef<User>[] => {
  const { handleEdit, handleDelete, handleView } = props;

  return [
    {
      id: "user",
      header: "用户",
      accessorKey: "full_name",
      size: 240,
      meta: { headerClassName: "min-w-52", cellClassName: "min-w-52 align-middle" },
      cell: ({ row }) => {
        const record = row.original;
        const roleMeta = getRoleMeta(record.role_code);
        const displayName = record.full_name?.trim() || "未命名用户";
        const secondaryId = formatUserSecondaryId(record);
        const initial = getUserInitial(record.full_name, record.username);

        return (
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold select-none",
                roleMeta.avatarClassName,
                !record.is_active && "opacity-60",
              )}
              aria-hidden="true"
            >
              {initial}
            </span>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => handleView(record)}
                title={displayName}
                className="block max-w-full truncate bg-transparent p-0 text-left text-base font-medium leading-5 text-text-base transition-colors hover:text-primary focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-light)]"
              >
                {displayName}
              </button>
              <div
                className="mt-0.5 truncate font-mono text-xs leading-4 tabular-nums text-[var(--ws-color-text-tertiary)]"
                title={secondaryId}
              >
                {secondaryId}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      id: "study_year",
      header: "学年",
      accessorKey: "study_year",
      size: 84,
      meta: { headerClassName: "w-20", cellClassName: "w-20 align-middle" },
      cell: ({ row }) =>
        row.original.study_year ? (
          <span className="font-mono text-xs tabular-nums text-text-secondary">
            {row.original.study_year}
          </span>
        ) : (
          <span className="text-xs text-[var(--ws-color-text-tertiary)]">—</span>
        ),
    },
    {
      id: "class_name",
      header: "班级",
      accessorKey: "class_name",
      size: 136,
      meta: { headerClassName: "w-36", cellClassName: "w-36 align-middle" },
      cell: ({ row }) =>
        row.original.class_name ? (
          <span
            className="block max-w-full truncate text-sm font-medium text-text-secondary"
            title={row.original.class_name}
          >
            {row.original.class_name}
          </span>
        ) : (
          <span className="text-sm text-[var(--ws-color-text-tertiary)]">—</span>
        ),
    },
    {
      id: "role_code",
      header: "角色",
      accessorKey: "role_code",
      size: 108,
      meta: { headerClassName: "w-28", cellClassName: "w-28 align-middle" },
      cell: ({ row }) => {
        const roleMeta = getRoleMeta(row.original.role_code);
        return (
          <Badge
            variant={roleMeta.badgeVariant}
            className={cn("font-medium", roleMeta.badgeClassName)}
          >
            {roleMeta.label}
          </Badge>
        );
      },
    },
    {
      id: "is_active",
      header: "状态",
      accessorKey: "is_active",
      size: 88,
      meta: { headerClassName: "w-24", cellClassName: "w-24 align-middle" },
      cell: ({ row }) => (
        <Badge
          variant={row.original.is_active ? "success" : "danger"}
          className="gap-1.5 font-medium"
        >
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              row.original.is_active ? "bg-success" : "bg-error",
            )}
            aria-hidden="true"
          />
          {row.original.is_active ? "活跃" : "停用"}
        </Badge>
      ),
    },
    {
      id: "updated_at",
      header: "更新时间",
      accessorKey: "updated_at",
      size: 144,
      meta: { headerClassName: "w-36", cellClassName: "w-36 align-middle" },
      cell: ({ row }) =>
        row.original.updated_at ? (
          <span
            className="whitespace-nowrap font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]"
            title={dayjs(row.original.updated_at).format("YYYY-MM-DD HH:mm:ss")}
          >
            {dayjs(row.original.updated_at).format("YYYY-MM-DD HH:mm")}
          </span>
        ) : (
          <span className="text-xs text-[var(--ws-color-text-tertiary)]">—</span>
        ),
    },
    {
      id: "action",
      header: () => <div className="text-right">操作</div>,
      size: 112,
      meta: { headerClassName: "w-28 text-right", cellClassName: "w-28 align-middle" },
      cell: ({ row }) => {
        const record = row.original;
        return (
          <TooltipProvider delayDuration={150}>
            <div className="flex items-center justify-end gap-1 opacity-80 transition-opacity duration-150 group-hover:opacity-100 group-data-[state=selected]:opacity-100 focus-within:opacity-100">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-info-soft)] hover:text-[var(--ws-color-info)]"
                    aria-label={`查看用户 ${record.full_name} 详情`}
                    title="查看详情"
                    onClick={() => handleView(record)}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>查看详情</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] rounded-sm p-0 text-text-secondary hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]"
                    aria-label={`编辑用户 ${record.full_name}`}
                    title="编辑"
                    onClick={() => handleEdit(record)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>编辑</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] rounded-sm p-0 text-text-secondary hover:bg-error-soft hover:text-destructive"
                    aria-label={`删除用户 ${record.full_name}`}
                    title="删除"
                    onClick={() => handleDelete(record.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>删除</TooltipContent>
              </Tooltip>
            </div>
          </TooltipProvider>
        );
      },
    },
  ];
};
