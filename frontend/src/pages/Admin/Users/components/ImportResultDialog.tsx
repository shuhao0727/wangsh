import { useState } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTablePagination } from "@/components/ui/data-table";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { UserImportResult } from "@services/users";

export default function ImportResultDialog({ result, onClose }: {
  result: UserImportResult;
  onClose: () => void;
}) {
  const [{ page, pageSize }, setPagination] = useState({ page: 1, pageSize: 20 });
  const first = (page - 1) * pageSize;
  const totalPages = Math.ceil(result.errors.length / pageSize);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>用户导入结果</DialogTitle>
          <DialogDescription>
            新增 {result.imported_count}，更新 {result.updated_count}，失败 {result.error_count}。
            表头后的第一条记录编号为 1，CSV 模板说明也计入编号，空行跳过。
          </DialogDescription>
        </DialogHeader>

        <dl className="m-0 grid grid-cols-3 gap-2.5" aria-label="导入统计">
          <div className="rounded-[var(--ws-radius-sm)] bg-success-soft px-3.5 py-2.5">
            <dt className="text-xs text-text-secondary">新增</dt>
            <dd className="m-0 mt-1 font-mono text-base font-medium tabular-nums text-success">
              {result.imported_count}
            </dd>
          </div>
          <div className="rounded-[var(--ws-radius-sm)] bg-primary-soft px-3.5 py-2.5">
            <dt className="text-xs text-text-secondary">更新</dt>
            <dd className="m-0 mt-1 font-mono text-base font-medium tabular-nums text-primary">
              {result.updated_count}
            </dd>
          </div>
          <div
            className={cn(
              "rounded-[var(--ws-radius-sm)] px-3.5 py-2.5",
              result.error_count > 0 ? "bg-error-soft" : "bg-[var(--ws-color-surface-2)]",
            )}
          >
            <dt className="text-xs text-text-secondary">失败</dt>
            <dd
              className={cn(
                "m-0 mt-1 font-mono text-base font-medium tabular-nums",
                result.error_count > 0 ? "text-error" : "text-[var(--ws-color-text-tertiary)]",
              )}
            >
              {result.error_count}
            </dd>
          </div>
        </dl>

        {result.errors.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--ws-color-text-tertiary)]">
              <span className="inline-flex items-center gap-1.5 font-medium text-text-secondary">
                <AlertCircle className="h-3.5 w-3.5 text-error" aria-hidden="true" />
                异常明细
              </span>
              <span className="font-mono tabular-nums">共 {result.errors.length} 条</span>
            </div>

            <ul className="m-0 max-h-[42dvh] list-none space-y-2 overflow-y-auto rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] p-2.5 text-sm">
              {result.errors.slice(first, first + pageSize).map((row) => (
                <li
                  key={row.row_number}
                  className="rounded-[var(--ws-radius-sm)] bg-surface px-3.5 py-2.5 break-words"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full bg-error-soft px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-error">
                      第 {row.row_number} 行
                    </span>
                    {row.student_id ? (
                      <span className="font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]">
                        {row.student_id}
                      </span>
                    ) : null}
                    {row.full_name ? (
                      <span className="font-medium text-text-base">{row.full_name}</span>
                    ) : null}
                  </div>
                  <div className="mt-1 text-xs leading-5 text-text-secondary">
                    {row.message || "该行导入失败"}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-[var(--ws-radius-sm)] bg-success-soft px-4 py-3 text-sm text-success">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>全部记录已成功导入，无异常行。</span>
          </div>
        )}

        {result.errors.length > 20 && (
          <DataTablePagination
            currentPage={page}
            totalPages={totalPages}
            total={result.errors.length}
            pageSize={pageSize}
            onPageChange={(nextPage, size) => setPagination({ page: nextPage, pageSize: size ?? pageSize })}
          />
        )}

        <DialogFooter className="border-t border-[var(--ws-color-border-secondary)] pt-4">
          <DialogClose asChild>
            <Button variant="outline">关闭</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
