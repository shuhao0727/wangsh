import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import dayjs from "dayjs";
import {
  FileText,
  FolderOpen,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { categoryApi } from "@services";
import { logger } from "@services/logger";
import type { CategoryWithUsage } from "@services";
import EmptyState from "@components/Common/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, DataTablePagination } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import {
  CATEGORY_TONE_OPTIONS,
  type CategoryToneKey,
  getAutoCategoryVisual,
  getCategoryCustomTone,
  getCategoryVisual,
  getCategoryVisualByTone,
  setCategoryCustomTone,
  useCategoryToneVersion,
} from "@pages/Articles/components/ArticleItem";

type CategoryManageModalProps = {
  visible: boolean;
  onClose: () => void;
  onCategoryChange?: () => void;
};

const SORT_DEFAULT = "__default__";

const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "请输入分类名称")
    .max(50, "分类名称不能超过 50 个字符"),
  slug: z
    .string()
    .trim()
    .min(1, "请输入 URL 标识")
    .max(50, "URL 标识不能超过 50 个字符")
    .regex(/^[a-z0-9-]+$/, "URL 标识只能包含小写字母、数字和横线"),
  description: z.string().max(200, "描述不能超过 200 个字符"),
});

type CategoryFormValues = z.infer<typeof categoryFormSchema>;

const emptyFormValues: CategoryFormValues = {
  name: "",
  slug: "",
  description: "",
};

const CategoryEditDialog: React.FC<{
  open: boolean;
  category: CategoryWithUsage | null;
  isCreateMode: boolean;
  onSave: () => void;
  onCancel: () => void;
}> = ({ open, category, isCreateMode, onSave, onCancel }) => {
  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: emptyFormValues,
  });
  const [selectedTone, setSelectedTone] = useState<CategoryToneKey | "auto">("auto");

  useEffect(() => {
    if (!open) return;
    if (category) {
      form.reset({
        name: category.name || "",
        slug: category.slug || "",
        description: category.description || "",
      });
      setSelectedTone(getCategoryCustomTone(category) ?? "auto");
      return;
    }
    form.reset(emptyFormValues);
    setSelectedTone("auto");
  }, [category, form, open]);

  const name = form.watch("name");
  const slugValue = form.watch("slug");
  const description = form.watch("description") || "";
  const autoVisual = getAutoCategoryVisual({
    name: name || category?.name || "",
    slug: slugValue || category?.slug || "",
  });
  const visual =
    selectedTone === "auto" ? autoVisual : getCategoryVisualByTone(selectedTone);

  const generateSlug = () => {
    if (!name.trim()) return;
    const slug = name
      .toLowerCase()
      .replace(/\s+/g, "-")
      .replace(/[^a-z0-9-]/g, "");
    form.setValue("slug", slug, { shouldDirty: true, shouldValidate: true });
  };

  const handleSubmit = async (values: CategoryFormValues) => {
    try {
      const payload = {
        name: values.name.trim(),
        slug: values.slug.trim(),
        description: values.description.trim() || null,
      };
      if (isCreateMode) {
        await categoryApi.createCategory(payload);
        setCategoryCustomTone(
          { slug: payload.slug, name: payload.name },
          selectedTone === "auto" ? null : selectedTone,
        );
        showMessage.success("分类创建成功");
      } else if (category) {
        await categoryApi.updateCategory(category.id, payload);
        setCategoryCustomTone(
          { slug: payload.slug, name: payload.name },
          selectedTone === "auto" ? null : selectedTone,
          category,
        );
        showMessage.success("分类更新成功");
      }
      onSave();
    } catch (error: any) {
      logger.error("保存分类失败:", error);
      showMessage.error(error.response?.data?.detail || "保存分类失败，请检查表单数据");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="pb-1">
          <DialogTitle className="flex items-center gap-2.5 text-lg font-semibold text-text-base">
            <span
              className={`grid h-8 w-8 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] transition-colors duration-200 ${visual.iconBoxClassName}`}
              aria-hidden="true"
            >
              <FolderOpen className="h-4 w-4" />
            </span>
            <span>{isCreateMode ? "新增分类" : "编辑分类"}</span>
          </DialogTitle>
          <DialogDescription className="text-sm text-text-secondary">
            分类用于文章归档、前台展示与列表筛选，可自动匹配语义色标，也可手动指定专属色。
          </DialogDescription>
        </DialogHeader>

        <div className="ws-dawn-band space-y-2.5 rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-text-secondary">前台与列表色标预览</span>
            <Badge
              variant={visual.badgeVariant}
              className="max-w-[12rem] gap-1.5 text-xs font-medium transition-colors duration-200"
            >
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${visual.dotClassName}`} aria-hidden="true" />
              <span className="truncate">{name.trim() || category?.name || "新分类"}</span>
            </Badge>
          </div>
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="radiogroup"
            aria-label="选择分类色标"
          >
            <span className="mr-1 text-xs text-text-tertiary">色标偏好</span>
            <button
              type="button"
              role="radio"
              aria-checked={selectedTone === "auto"}
              onClick={() => setSelectedTone("auto")}
              className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors ${
                selectedTone === "auto"
                  ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                  : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:border-[var(--ws-color-border-strong)]"
              }`}
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              自动
            </button>
            {CATEGORY_TONE_OPTIONS.map((opt) => {
              const active = selectedTone === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelectedTone(opt.key)}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-[var(--ws-color-primary)] bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]"
                      : "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] text-text-secondary hover:border-[var(--ws-color-border-strong)]"
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${opt.swatchClassName}`}
                    aria-hidden="true"
                  />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <Form {...form}>
          <form className="space-y-4" onSubmit={form.handleSubmit(handleSubmit)}>
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-text-secondary">
                    分类名称
                  </FormLabel>
                  <FormControl>
                    <Input
                      className="h-[var(--ws-control-height)] text-sm"
                      placeholder="请输入分类名称"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="slug"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between gap-2">
                    <FormLabel className="text-sm font-medium text-text-secondary">
                      URL 标识 (slug)
                    </FormLabel>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-primary hover:bg-primary-soft hover:text-primary"
                      onClick={generateSlug}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      从名称生成
                    </Button>
                  </div>
                  <FormControl>
                    <Input
                      className="h-[var(--ws-control-height)] font-mono text-sm"
                      placeholder="例如：algorithm-basics"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium text-text-secondary">
                    分类描述
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      maxLength={200}
                      placeholder="请输入分类描述（选填）"
                      className="resize-none border-[var(--ws-control-border)] bg-[var(--ws-control-bg)] text-sm text-text-base hover:border-[var(--ws-color-border-strong)] focus-visible:border-primary focus-visible:bg-surface focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-light)]"
                      {...field}
                    />
                  </FormControl>
                  <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                    <FormMessage />
                    <span className="ml-auto font-mono tabular-nums text-[var(--ws-color-text-tertiary)]">
                      {description.length}/200
                    </span>
                  </div>
                </FormItem>
              )}
            />

            <DialogFooter className="gap-2 pt-2 sm:space-x-0">
              <Button
                type="button"
                variant="outline"
                className="h-[var(--ws-control-height)] text-sm"
                onClick={onCancel}
                disabled={form.formState.isSubmitting}
              >
                取消
              </Button>
              <Button
                type="submit"
                className="h-[var(--ws-control-height)] text-sm"
                disabled={form.formState.isSubmitting}
              >
                {form.formState.isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                {isCreateMode ? "创建分类" : "保存修改"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

const CategoryManageModal: React.FC<CategoryManageModalProps> = ({
  visible,
  onClose,
  onCategoryChange,
}) => {
  const categoryToneVersion = useCategoryToneVersion();
  const [loading, setLoading] = useState(false);
  const [rawCategories, setRawCategories] = useState<CategoryWithUsage[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [rowSelection, setRowSelection] = useState<Record<string, boolean>>({});
  const [searchText, setSearchText] = useState("");
  const [sortBy, setSortBy] = useState<string | undefined>(undefined);

  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editingCategory, setEditingCategory] =
    useState<CategoryWithUsage | null>(null);
  const [isCreateMode, setIsCreateMode] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    onOk: () => void;
  } | null>(null);

  const loadCategories = useCallback(async () => {
    try {
      setLoading(true);
      const response = await categoryApi.listCategories({
        page: 1,
        size: 100,
        include_usage_count: true,
      });
      const listData = response.data;

      const normalized = (listData?.categories || []).map((category) => {
        if ("article_count" in category) return category as CategoryWithUsage;
        return { ...category, article_count: 0 } as CategoryWithUsage;
      });

      setRawCategories(normalized);
      setRowSelection({});
    } catch (error) {
      logger.error("加载分类列表失败:", error);
      showMessage.error("加载分类列表失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    void loadCategories();
  }, [loadCategories, visible]);

  const categories = useMemo(() => {
    let next = rawCategories;
    const keyword = searchText.trim().toLowerCase();
    if (keyword) {
      next = next.filter(
        (item) =>
          String(item.name || "").toLowerCase().includes(keyword) ||
          String(item.slug || "").toLowerCase().includes(keyword) ||
          String(item.description || "").toLowerCase().includes(keyword),
      );
    }
    if (sortBy) {
      const byName = (a: CategoryWithUsage, b: CategoryWithUsage) =>
        String(a.name || "").localeCompare(String(b.name || ""));
      const byArticles = (a: CategoryWithUsage, b: CategoryWithUsage) =>
        (a.article_count || 0) - (b.article_count || 0);
      const byCreated = (a: CategoryWithUsage, b: CategoryWithUsage) =>
        dayjs(a.created_at).valueOf() - dayjs(b.created_at).valueOf();
      next = [...next].sort((a, b) => {
        switch (sortBy) {
          case "name_asc":
            return byName(a, b);
          case "name_desc":
            return byName(b, a);
          case "articles_asc":
            return byArticles(a, b);
          case "articles_desc":
            return byArticles(b, a);
          case "created_asc":
            return byCreated(a, b);
          case "created_desc":
            return byCreated(b, a);
          default:
            return 0;
        }
      });
    }
    return next;
  }, [rawCategories, searchText, sortBy]);

  const total = categories.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const pagedCategories = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return categories.slice(start, start + pageSize);
  }, [categories, currentPage, pageSize]);

  useEffect(() => {
    const allowedIds = new Set(pagedCategories.map((item) => String(item.id)));
    setRowSelection((prev) => {
      const next = Object.fromEntries(
        Object.entries(prev).filter(([id, checked]) => checked && allowedIds.has(id)),
      );
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (
        prevKeys.length === nextKeys.length &&
        prevKeys.every((key) => prev[key] === next[key])
      ) {
        return prev;
      }
      return next;
    });
  }, [pagedCategories]);

  const selectedRowKeys = useMemo(
    () =>
      Object.keys(rowSelection)
        .filter((id) => rowSelection[id])
        .map((id) => Number(id)),
    [rowSelection],
  );

  const handlePageChange = useCallback(
    (page: number, size?: number) => {
      const nextSize = size || pageSize;
      const maxPage = Math.max(1, Math.ceil(total / nextSize));
      const nextPage = Math.max(1, Math.min(maxPage, page));
      setCurrentPage(nextPage);
      if (size) setPageSize(size);
    },
    [pageSize, total],
  );

  const handleEdit = useCallback((record: CategoryWithUsage) => {
    setEditingCategory(record);
    setIsCreateMode(false);
    setEditModalVisible(true);
  }, []);

  const handleDelete = useCallback(
    async (id: number) => {
      try {
        await categoryApi.deleteCategory(id);
        showMessage.success("分类删除成功");
        await loadCategories();
        onCategoryChange?.();
      } catch (error: any) {
        logger.error("删除分类失败:", error);
        showMessage.error(error.response?.data?.detail || "删除分类失败");
      }
    },
    [loadCategories, onCategoryChange],
  );

  const handleAddCategory = useCallback(() => {
    setEditingCategory(null);
    setIsCreateMode(true);
    setEditModalVisible(true);
  }, []);

  const handleEditFormSave = useCallback(async () => {
    setEditModalVisible(false);
    await loadCategories();
    onCategoryChange?.();
  }, [loadCategories, onCategoryChange]);

  const handleBatchDelete = async () => {
    if (selectedRowKeys.length === 0) {
      showMessage.warning("请选择要删除的分类");
      return;
    }
    setConfirmState({
      message: `确定删除选中的 ${selectedRowKeys.length} 个分类吗？`,
      onOk: async () => {
        try {
          setLoading(true);
          for (const id of selectedRowKeys) {
            await categoryApi.deleteCategory(id);
          }
          showMessage.success(`成功删除 ${selectedRowKeys.length} 个分类`);
          await loadCategories();
          onCategoryChange?.();
        } catch (error) {
          logger.error("批量删除失败:", error);
          showMessage.error("批量删除失败");
        } finally {
          setLoading(false);
        }
      },
    });
  };

  const handleClearAllFilters = useCallback(() => {
    setSearchText("");
    setSortBy(undefined);
    setCurrentPage(1);
  }, []);

  const hasCategoryFilters = searchText.trim() !== "" || Boolean(sortBy);

  const columns = useMemo<ColumnDef<CategoryWithUsage>[]>(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <label className="inline-flex h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] cursor-pointer items-center justify-center">
            <Checkbox
              aria-label="选择当前页全部分类"
              checked={
                table.getIsAllPageRowsSelected() ||
                (table.getIsSomePageRowsSelected() ? "indeterminate" : false)
              }
              onCheckedChange={(checked) => table.toggleAllPageRowsSelected(checked === true)}
            />
          </label>
        ),
        cell: ({ row }) => (
          <label className="inline-flex h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] cursor-pointer items-center justify-center">
            <Checkbox
              aria-label={`选择分类 ${row.original.name}`}
              checked={row.getIsSelected()}
              onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            />
          </label>
        ),
        enableSorting: false,
        enableHiding: false,
        size: 44,
        meta: { className: "w-11 align-middle" },
      },
      {
        id: "name",
        header: "分类名称",
        accessorKey: "name",
        size: 220,
        meta: { className: "min-w-[11rem] align-middle" },
        cell: ({ row }) => {
          const visual = getCategoryVisual(row.original);
          return (
            <div className="flex min-w-0 max-w-[16rem] items-center gap-3">
              <span
                className={`grid h-8 w-8 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] ${visual.iconBoxClassName}`}
                aria-hidden="true"
              >
                <FolderOpen className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div
                  className="truncate text-base font-medium leading-5 text-text-base"
                  title={row.original.name}
                >
                  {row.original.name}
                </div>
                {row.original.slug ? (
                  <div
                    title={`/${row.original.slug}`}
                    className="mt-0.5 truncate font-mono text-xs leading-4 text-[var(--ws-color-text-tertiary)]"
                  >
                    /{row.original.slug}
                  </div>
                ) : null}
              </div>
            </div>
          );
        },
      },
      {
        id: "description",
        header: "描述",
        accessorKey: "description",
        size: 220,
        meta: { className: "min-w-[10rem] align-middle" },
        cell: ({ row }) =>
          row.original.description ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <div
                  title={row.original.description}
                  className="max-w-[15rem] truncate text-sm text-text-secondary"
                >
                  {row.original.description}
                </div>
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-xs break-words text-xs">
                {row.original.description}
              </TooltipContent>
            </Tooltip>
          ) : (
            <span className="text-sm text-[var(--ws-color-text-tertiary)]">—</span>
          ),
      },
      {
        id: "article_count",
        header: "文章数量",
        accessorFn: (row) => row.article_count || 0,
        size: 108,
        meta: { className: "w-28 align-middle" },
        cell: ({ row }) => {
          const count = row.original.article_count || 0;
          const visual = getCategoryVisual(row.original);
          return (
            <Badge
              variant={visual.badgeVariant}
              className="gap-1 font-mono text-xs font-medium tabular-nums"
            >
              <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
              {count} 篇
            </Badge>
          );
        },
      },
      {
        id: "created_at",
        header: "创建时间",
        accessorKey: "created_at",
        size: 136,
        meta: { className: "w-36 align-middle" },
        cell: ({ row }) => {
          const created = row.original.created_at ? dayjs(row.original.created_at) : null;
          return created?.isValid() ? (
            <time
              dateTime={row.original.created_at}
              title={created.format("YYYY-MM-DD HH:mm:ss")}
              className="whitespace-nowrap font-mono text-xs tabular-nums text-[var(--ws-color-text-tertiary)]"
            >
              {created.format("YYYY-MM-DD HH:mm")}
            </time>
          ) : (
            <span className="font-mono text-xs text-[var(--ws-color-text-tertiary)]">—</span>
          );
        },
      },
      {
        id: "action",
        header: "操作",
        size: 92,
        meta: {
          headerClassName: "w-24 text-right align-middle",
          cellClassName: "w-24 text-right align-middle",
        },
        cell: ({ row }) => (
          <div className="inline-flex items-center justify-end gap-1 opacity-80 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
            <Button
              size="icon"
              variant="ghost"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]"
              title="编辑分类"
              aria-label={`编辑分类 ${row.original.name}`}
              onClick={() => handleEdit(row.original)}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-error-soft hover:text-destructive"
              title="删除分类"
              aria-label={`删除分类 ${row.original.name}`}
              onClick={() => {
                setConfirmState({
                  message: `确定要删除分类「${row.original.name}」吗？删除后不可恢复。`,
                  onOk: () => {
                    void handleDelete(row.original.id);
                  },
                });
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    [categoryToneVersion, handleDelete, handleEdit],
  );

  const table = useReactTable({
    data: pagedCategories,
    columns,
    state: { rowSelection },
    getRowId: (row) => String(row.id),
    enableRowSelection: true,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <>
      <Dialog
        open={visible}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <DialogContent className="w-[95vw] gap-0 overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="ws-dawn-band border-b border-[var(--ws-color-border-secondary)] px-6 py-4 pr-12">
            <DialogTitle className="flex items-center gap-2.5 text-lg font-semibold leading-6 text-text-base">
              <span
                className="grid h-8 w-8 shrink-0 place-content-center rounded-[var(--ws-radius-sm)] bg-primary-soft text-primary ring-1 ring-inset ring-[var(--ws-color-border-secondary)]"
                aria-hidden="true"
              >
                <FolderOpen className="h-4 w-4" />
              </span>
              <span>分类管理</span>
              <Badge
                variant="neutral"
                className="font-mono text-xs font-medium tabular-nums text-text-secondary"
              >
                {total}
              </Badge>
            </DialogTitle>
            <DialogDescription className="text-sm text-text-secondary">
              管理文章分类、URL 标识与关联文章统计。
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[calc(90vh-6rem)] overflow-y-auto bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-6 pb-3 pt-4">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-60">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary"
                    aria-hidden="true"
                  />
                  <Input
                    aria-label="搜索分类名称或 slug"
                    value={searchText}
                    className={
                      searchText
                        ? "h-[var(--ws-control-height)] pl-9 pr-8 text-sm"
                        : "h-[var(--ws-control-height)] pl-9 text-sm"
                    }
                    placeholder="搜索分类名称或 slug..."
                    onChange={(e) => {
                      setSearchText(e.target.value);
                      setCurrentPage(1);
                    }}
                  />
                  {searchText ? (
                    <button
                      type="button"
                      aria-label="清空分类搜索"
                      onClick={() => {
                        setSearchText("");
                        setCurrentPage(1);
                      }}
                      className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>

                <Select
                  value={sortBy || SORT_DEFAULT}
                  onValueChange={(value) => {
                    setSortBy(value === SORT_DEFAULT ? undefined : value);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger
                    aria-label="排序方式"
                    className="h-[var(--ws-control-height)] w-full text-sm sm:w-40"
                  >
                    <SelectValue placeholder="默认排序" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={SORT_DEFAULT} className="text-sm">
                      默认排序
                    </SelectItem>
                    <SelectItem value="name_asc" className="text-sm">
                      名称升序
                    </SelectItem>
                    <SelectItem value="name_desc" className="text-sm">
                      名称降序
                    </SelectItem>
                    <SelectItem value="articles_desc" className="text-sm">
                      文章数由高到低
                    </SelectItem>
                    <SelectItem value="articles_asc" className="text-sm">
                      文章数由低到高
                    </SelectItem>
                    <SelectItem value="created_desc" className="text-sm">
                      最新创建
                    </SelectItem>
                    <SelectItem value="created_asc" className="text-sm">
                      最早创建
                    </SelectItem>
                  </SelectContent>
                </Select>

                {hasCategoryFilters ? (
                  <Button
                    variant="ghost"
                    className="h-[var(--ws-control-height)] px-2.5 text-sm text-text-secondary hover:text-text-base"
                    onClick={handleClearAllFilters}
                  >
                    清空
                  </Button>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="outline"
                  className="h-[var(--ws-control-height)] text-sm"
                  onClick={() => void loadCategories()}
                  disabled={loading}
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  刷新
                </Button>
                <Button
                  className="h-[var(--ws-control-height)] text-sm"
                  onClick={handleAddCategory}
                >
                  <Plus className="h-4 w-4" />
                  新增分类
                </Button>
              </div>
            </div>

            {selectedRowKeys.length > 0 ? (
              <div className="px-6 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm bg-primary-soft px-4 py-2">
                  <div className="text-sm text-text-base">
                    已选择{" "}
                    <span className="font-mono font-semibold tabular-nums text-primary">
                      {selectedRowKeys.length}
                    </span>{" "}
                    个分类
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setRowSelection({})}
                    >
                      取消选择
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:bg-error-soft hover:text-destructive"
                      onClick={() => void handleBatchDelete()}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      批量删除
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="px-6 pb-5">
              {!loading && categories.length === 0 ? (
                hasCategoryFilters ? (
                  <EmptyState
                    variant="no-results"
                    description="没有找到匹配的分类，试试调整关键词或排序方式"
                    action={
                      <Button variant="outline" size="sm" onClick={handleClearAllFilters}>
                        清空筛选
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    description="暂无分类数据，创建第一个分类用于文章归档"
                    action={
                      <Button size="sm" onClick={handleAddCategory}>
                        <Plus className="h-4 w-4" />
                        添加第一个分类
                      </Button>
                    }
                  />
                )
              ) : (
                <TooltipProvider delayDuration={180}>
                  <DataTable
                    table={table}
                    loading={loading}
                    loadingRows={5}
                    tableClassName="w-full"
                    getRowClassName={() => "group"}
                  />
                  {!loading && total > 0 ? (
                    <div className="flex justify-end pt-3.5">
                      <DataTablePagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        total={total}
                        pageSize={pageSize}
                        pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
                        onPageChange={handlePageChange}
                      />
                    </div>
                  ) : null}
                </TooltipProvider>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <CategoryEditDialog
        open={editModalVisible}
        category={editingCategory}
        isCreateMode={isCreateMode}
        onSave={() => void handleEditFormSave()}
        onCancel={() => setEditModalVisible(false)}
      />

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null);
        }}
        title="确认操作"
        description={confirmState?.message ?? ""}
        confirmText="确认"
        variant="destructive"
        onConfirm={() => {
          confirmState?.onOk();
          setConfirmState(null);
        }}
      />
    </>
  );
};

export default CategoryManageModal;
