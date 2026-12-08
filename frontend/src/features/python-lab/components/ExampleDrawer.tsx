import type React from "react";
import { useMemo, useRef, useState } from "react";
import { Bug, CheckCircle2, Download, FilePlus2, PenLine, Sparkles, Upload } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { PYTHON_CURRICULUM_MODULES, PYTHON_LAB_EXAMPLES } from "../curriculum/examples";
import type { CurriculumModule, ExampleKind, PythonLabExample } from "../types";

export interface ExampleDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentExampleId: string;
  currentCode: string;
  onSelectExample: (example: PythonLabExample) => void;
  onNewScratch: () => void;
  onImportCode: (code: string, filename: string) => void;
}

const KIND_FILTERS: Array<{ value: "all" | ExampleKind; label: string }> = [
  { value: "all", label: "全部模式" },
  { value: "demo", label: "典例演示" },
  { value: "debug", label: "找错排错" },
  { value: "challenge", label: "填空自检" },
];

const KIND_META: Record<ExampleKind, { label: string; className: string }> = {
  demo: {
    label: "典例演示",
    className: "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
  },
  debug: {
    label: "找错排错",
    className: "bg-[var(--ws-color-warning-soft)] text-[var(--ws-color-warning)]",
  },
  challenge: {
    label: "填空自检",
    className: "bg-[var(--ws-color-success-soft)] text-[var(--ws-color-success)]",
  },
};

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
  const [activeKind, setActiveKind] = useState<"all" | ExampleKind>("all");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    return PYTHON_LAB_EXAMPLES.filter((item) => {
      if (activeModule !== "全部" && item.module !== activeModule) return false;
      if (activeKind !== "all" && item.kind !== activeKind) return false;
      return true;
    });
  }, [activeKind, activeModule]);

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
          <SheetTitle>教科版高中信息科技 Python 微实验库</SheetTitle>
          <SheetDescription>
            覆盖必修 1《数据与计算》与选必 1《数据与数据结构》共 {PYTHON_LAB_EXAMPLES.length} 个案例（含典例演示、找错排错与填空自检），修改代码自动本地保存。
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

        {/* 实验模式筛选 */}
        <div className="flex flex-wrap items-center gap-1.5">
          {KIND_FILTERS.map((opt) => {
            const active = activeKind === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveKind(opt.value)}
                className={`inline-flex items-center gap-1 rounded-sm border px-2 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                    : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:text-text-base"
                }`}
              >
                {opt.value === "demo" && <Sparkles className="h-3 w-3" aria-hidden="true" />}
                {opt.value === "debug" && <Bug className="h-3 w-3" aria-hidden="true" />}
                {opt.value === "challenge" && <PenLine className="h-3 w-3" aria-hidden="true" />}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* 教科版课标模块筛选 */}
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
          {filtered.length === 0 ? (
            <div className="rounded-md border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] p-6 text-center text-xs text-text-tertiary">
              当前筛选条件下暂无案例，请切换模块或实验模式查看。
            </div>
          ) : (
            filtered.map((item) => {
              const selected = item.id === currentExampleId;
              const kindMeta = KIND_META[item.kind];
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
                    <div className="flex shrink-0 items-center gap-1">
                      <span className={`rounded-sm px-1.5 py-0.5 text-xs font-medium ${kindMeta.className}`}>
                        {kindMeta.label}
                      </span>
                      <span className="rounded-sm bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 text-xs text-text-secondary">
                        {item.level}
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-text-secondary">{item.tip}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    <span className="rounded-sm bg-[var(--ws-color-info-soft)] px-1.5 py-0.5 text-xs text-[var(--ws-color-info)]">
                      {item.textbookUnit ?? item.module}
                    </span>
                    {item.selfCheckCases && item.selfCheckCases.length > 0 && (
                      <span className="inline-flex items-center gap-0.5 rounded-sm bg-[var(--ws-color-success-soft)] px-1.5 py-0.5 text-xs text-[var(--ws-color-success)]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>含 {item.selfCheckCases.length} 组自测</span>
                      </span>
                    )}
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
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};
