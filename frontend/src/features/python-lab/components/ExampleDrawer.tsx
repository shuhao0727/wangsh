import React, { useMemo, useRef, useState } from "react";
import { Download, FilePlus2, Upload } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { PYTHON_CURRICULUM_MODULES, PYTHON_LAB_EXAMPLES } from "../curriculum/examples";
import type { CurriculumModule, PythonLabExample } from "../types";

export interface ExampleDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentExampleId: string;
  currentCode: string;
  onSelectExample: (example: PythonLabExample) => void;
  onNewScratch: () => void;
  onImportCode: (code: string, filename: string) => void;
}

export const ExampleDrawer: React.FC<ExampleDrawerProps> = ({
  open,
  onOpenChange,
  currentExampleId,
  currentCode,
  onSelectExample,
  onNewScratch,
  onImportCode,
}) => {
  const [activeModule, setActiveModule] = useState<"全部" | CurriculumModule>("全部");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    if (activeModule === "全部") return PYTHON_LAB_EXAMPLES;
    return PYTHON_LAB_EXAMPLES.filter((item) => item.module === activeModule);
  }, [activeModule]);

  const handleExportPy = () => {
    const blob = new Blob([currentCode], { type: "text/x-python;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${currentExampleId || "script"}.py`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    onImportCode(text, file.name);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="flex w-full max-w-md flex-col gap-3 p-4 sm:max-w-lg">
        <SheetHeader className="text-left">
          <SheetTitle>高中信息科技 Python 课标案例库</SheetTitle>
          <SheetDescription>
            覆盖顺序、分支、循环、常用数据结构与经典算法共 {PYTHON_LAB_EXAMPLES.length} 个课堂案例，修改代码会自动本地保存。
          </SheetDescription>
        </SheetHeader>

        {/* 文件操作栏 */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--ws-color-border-secondary)] pb-3">
          <button
            type="button"
            onClick={() => {
              onNewScratch();
              onOpenChange(false);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] px-2.5 text-xs font-medium text-[var(--ws-color-primary)] hover:bg-[var(--ws-color-primary-muted)]"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>新建空白脚本</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 text-xs font-medium text-text-base hover:border-[var(--ws-color-primary)]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>导入 .py</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".py,.txt"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          <button
            type="button"
            onClick={handleExportPy}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] px-2.5 text-xs font-medium text-text-base hover:border-[var(--ws-color-primary)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>导出 .py</span>
          </button>
        </div>

        {/* 课标模块筛选 */}
        <div className="flex flex-wrap gap-1.5">
          {(["全部", ...PYTHON_CURRICULUM_MODULES] as const).map((mod) => {
            const active = activeModule === mod;
            return (
              <button
                key={mod}
                type="button"
                onClick={() => setActiveModule(mod)}
                className={`rounded-sm border px-2 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary)] text-white"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-text-secondary hover:text-text-base"
                }`}
              >
                {mod}
              </button>
            );
          })}
        </div>

        {/* 案例卡片列表 */}
        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {filtered.map((item) => {
            const selected = item.id === currentExampleId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectExample(item);
                  onOpenChange(false);
                }}
                className={`w-full rounded-md border p-3 text-left transition-colors ${
                  selected
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)]"
                    : "border-[var(--ws-color-border)] bg-[var(--ws-color-surface)] hover:border-[var(--ws-color-primary)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-text-base">{item.title}</span>
                  <span className="shrink-0 rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 text-xs text-text-secondary">
                    {item.level}
                  </span>
                </div>
                <p className="mt-1 text-xs text-text-secondary">{item.tip}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  <span className="rounded-sm bg-[var(--ws-color-info-soft)] px-1.5 py-0.5 text-xs text-[var(--ws-color-info)]">
                    {item.module}
                  </span>
                  {item.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 text-xs text-text-tertiary"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
};
