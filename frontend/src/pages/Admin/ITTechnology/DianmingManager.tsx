import { showMessage } from '@/lib/toast';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Pencil, Plus, RefreshCw, Search, Trash2, Users, X } from 'lucide-react';
import { ConfirmDialog } from "@components/Common/ConfirmDialog";

import { AdminFilterBar, AdminTablePanel } from '@/components/Admin';
import { Button } from '@/components/ui/button';
import { DataTablePagination } from '@/components/ui/data-table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from '@/constants/tableDefaults';
import { dianmingApi, type DianmingClass } from '@/services/xxjs/dianming';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

const formSchema = z.object({
  year: z.string().trim().min(1, '请输入年份，如 2024级'),
  class_name: z.string().trim().min(1, '请输入班级名称'),
  names_text: z.string().trim().min(1, '请输入学生名单'),
});

type FormValues = z.infer<typeof formSchema>;

const EMPTY_FORM_VALUES: FormValues = {
  year: '',
  class_name: '',
  names_text: '',
};

const DianmingManager: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [data, setData] = useState<DianmingClass[]>([]);
  const [editingRecord, setEditingRecord] = useState<DianmingClass | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [editorVisible, setEditorVisible] = useState(false);
  const requestSeq = useRef(0);
  const [confirmState, setConfirmState] = useState<{ message: string; onOk: () => Promise<void> } | null>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: EMPTY_FORM_VALUES,
  });

  const fetchData = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await dianmingApi.listClasses();
      setData(res);
    } catch (_error) {
      setLoadError(true);
      showMessage.error('获取班级列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchData();
  }, []);

  const displayedData = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return data;
    return data.filter((item) => {
      const year = String(item.year || '').toLowerCase();
      const className = String(item.class_name || '').toLowerCase();
      return year.includes(kw) || className.includes(kw);
    });
  }, [data, keyword]);

  const total = displayedData.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pageSafe = Math.min(page, totalPages);
  const start = (pageSafe - 1) * pageSize;
  const pageRows = displayedData.slice(start, start + pageSize);
  const editorTitle = editingRecord ? '编辑班级名单' : '新建/导入班级';
  const editorDescription = editingRecord ? '保存后覆盖当前班级名单。年份和班级固定，一行一个姓名。' : '直接粘贴学生名单，一行一个姓名。';

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const closeEditor = () => {
    requestSeq.current += 1;
    setEditorVisible(false);
    setEditingRecord(null);
    setFormLoading(false);
    form.reset(EMPTY_FORM_VALUES);
  };

  const openCreateEditor = () => {
    requestSeq.current += 1;
    setEditingRecord(null);
    setFormLoading(false);
    form.reset(EMPTY_FORM_VALUES);
    setEditorVisible(true);
  };

  const openEditEditor = (record: DianmingClass) => {
    const currentRequest = requestSeq.current + 1;
    requestSeq.current = currentRequest;

    setEditingRecord(record);
    setFormLoading(true);
    form.reset({
      year: record.year,
      class_name: record.class_name,
      names_text: '',
    });
    setEditorVisible(true);

    void dianmingApi
      .listStudents(record.year, record.class_name)
      .then((students) => {
        if (requestSeq.current !== currentRequest) return;
        form.reset({
          year: record.year,
          class_name: record.class_name,
          names_text: students.map((student) => student.student_name).join('\n'),
        });
      })
      .catch(() => {
        if (requestSeq.current === currentRequest) {
          showMessage.error('获取学生名单失败');
        }
      })
      .finally(() => {
        if (requestSeq.current === currentRequest) {
          setFormLoading(false);
        }
      });
  };

  const handleImport = async (values: FormValues) => {
    try {
      if (editingRecord) {
        await dianmingApi.updateClassStudents({
          year: editingRecord.year,
          class_name: editingRecord.class_name,
          names_text: values.names_text,
        });
        showMessage.success('更新成功');
      } else {
        await dianmingApi.importStudents({
          year: values.year,
          class_name: values.class_name,
          names_text: values.names_text,
        });
        showMessage.success('导入成功');
      }

      closeEditor();
      await fetchData();
    } catch (_error) {
      showMessage.error(editingRecord ? '更新失败' : '导入失败');
    }
  };

  const handleDelete = (record: DianmingClass) => {
    setConfirmState({
      message: `确定要删除「${record.year} · ${record.class_name}」及其所有学生吗？此操作不可撤销。`,
      onOk: async () => {
        if (deletingRef.current) return;
        deletingRef.current = true;
        setDeleting(true);
        try {
          await dianmingApi.deleteClass(record.year, record.class_name);
          showMessage.success('删除成功');
          await fetchData();
        } catch (_error) {
          showMessage.error('删除失败');
        } finally {
          deletingRef.current = false;
          setDeleting(false);
        }
      },
    });
  };

  const totalStudents = useMemo(() => data.reduce((sum, item) => sum + (Number(item.count) || 0), 0), [data]);
  const distinctYears = useMemo(() => new Set(data.map((item) => item.year).filter(Boolean)).size, [data]);

  return (
    <>
    <div className="flex h-full min-h-0 flex-col">
      <div className="ws-c1-stat-inline">
        <span className="ws-c1-stat-chip !items-center">
          <span
            className="grid h-6 w-6 place-content-center rounded-sm bg-primary-soft text-primary"
            aria-hidden="true"
          >
            <Users className="h-3.5 w-3.5" />
          </span>
          <span>班级总数</span>
          <strong className="!text-primary">{data.length}</strong>
        </span>
        <span className="ws-c1-stat-chip !items-center">
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
          <span>学生总数</span>
          <strong>{totalStudents.toLocaleString('zh-CN')}</strong>
        </span>
        <span className="ws-c1-stat-chip !items-center">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-indigo)]" aria-hidden="true" />
          <span>年份届别</span>
          <strong>{distinctYears}</strong>
        </span>
        {keyword.trim() ? (
          <span className="ml-auto font-mono text-xs text-text-tertiary tabular-nums">
            已匹配 {displayedData.length} / {data.length} 个班级
          </span>
        ) : null}
      </div>

      <AdminTablePanel
        ariaLabel="随机点名班级列表"
        loading={loading}
        error={loadError}
        errorDescription="获取班级列表失败，请重试"
        onRetry={() => void fetchData()}
        isEmpty={data.length === 0}
        emptyDescription="暂无班级数据"
        noResults={data.length > 0 && displayedData.length === 0}
        noResultsDescription="没有匹配的年份或班级"
        filters={
          <AdminFilterBar className="w-full justify-between">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary"
                  aria-hidden="true"
                />
                <Input
                  aria-label="搜索年份或班级名称"
                  value={keyword}
                  placeholder="搜索年份或班级名称..."
                  className={
                    keyword
                      ? 'h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] pr-8 text-sm'
                      : 'h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] text-sm'
                  }
                  onChange={(event) => {
                    setKeyword(event.target.value);
                    setPage(1);
                  }}
                />
                {keyword ? (
                  <button
                    type="button"
                    aria-label="清空搜索关键词"
                    onClick={() => {
                      setKeyword('');
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-[var(--ws-control-height)]"
                onClick={() => void fetchData()}
                disabled={loading}
              >
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                刷新
              </Button>
              <Button type="button" className="h-[var(--ws-control-height)]" onClick={openCreateEditor}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                新建/导入班级
              </Button>
            </div>
          </AdminFilterBar>
        }
        pagination={
          total > 0 ? (
            <DataTablePagination
              currentPage={pageSafe}
              totalPages={totalPages}
              total={total}
              pageSize={pageSize}
              pageSizeOptions={[...PAGE_SIZE_OPTIONS]}
              onPageChange={(nextPage, nextPageSize) => {
                if (nextPageSize && nextPageSize !== pageSize) {
                  setPageSize(nextPageSize);
                }
                setPage(nextPage);
              }}
            />
          ) : undefined
        }
      >
        <table className="w-full min-w-[42rem] table-fixed border-collapse text-left text-sm">
          <thead className="sticky top-0 z-10 border-y border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] text-xs font-semibold text-text-secondary">
            <tr>
              <th scope="col" className="w-36 px-3.5 py-2.5">年份/届别</th>
              <th scope="col" className="w-56 px-3.5 py-2.5">班级名称</th>
              <th scope="col" className="px-3.5 py-2.5">学生人数</th>
              <th scope="col" className="w-44 px-3.5 py-2.5 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ws-color-border-secondary)] border-b border-[var(--ws-color-border-secondary)]">
            {pageRows.map((row) => (
              <tr
                key={`${row.year}-${row.class_name}`}
                className="transition-colors hover:bg-[var(--ws-table-row-hover)]"
              >
                <td className="px-3.5 py-2.5 align-middle">
                  <span className="inline-flex max-w-full items-center truncate rounded-sm bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs font-medium text-text-secondary tabular-nums">
                    {row.year}
                  </span>
                </td>
                <td className="truncate px-3.5 py-2.5 align-middle font-medium text-text-base" title={row.class_name}>
                  {row.class_name}
                </td>
                <td className="px-3.5 py-2.5 align-middle font-mono text-sm tabular-nums text-text-base">
                  <span className="font-semibold text-primary">{row.count}</span>
                  <span className="ml-1 text-xs text-text-tertiary">人</span>
                </td>
                <td className="px-3.5 py-2.5 align-middle text-right">
                  <div className="inline-flex items-center justify-end gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-[var(--ws-control-height-sm)] text-text-secondary hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]"
                      onClick={() => openEditEditor(row)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      编辑
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-[var(--ws-control-height-sm)] text-text-secondary hover:bg-error-soft hover:text-destructive"
                      onClick={() => handleDelete(row)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      删除
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </AdminTablePanel>

      <Dialog
        open={editorVisible}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            closeEditor();
          }
        }}
      >
        <DialogContent className="sm:max-w-3xl max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editorTitle}</DialogTitle>
            <DialogDescription>{editorDescription}</DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(handleImport)} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <FormField
                  control={form.control}
                  name="year"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>年份/届别</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="例如：2024级"
                          readOnly={editingRecord !== null}
                          disabled={formLoading || form.formState.isSubmitting}
                          className={
                            editingRecord !== null
                              ? 'bg-[var(--ws-color-surface-2)] text-text-secondary cursor-default'
                              : undefined
                          }
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="class_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>班级名称</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="例如：软件工程1班"
                          readOnly={editingRecord !== null}
                          disabled={formLoading || form.formState.isSubmitting}
                          className={
                            editingRecord !== null
                              ? 'bg-[var(--ws-color-surface-2)] text-text-secondary cursor-default'
                              : undefined
                          }
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="names_text"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>学生名单</FormLabel>
                    <FormControl>
                      <Textarea
                        rows={15}
                        placeholder={formLoading ? '正在加载学生名单...' : '张三\n李四\n王五'}
                        disabled={formLoading || form.formState.isSubmitting}
                        {...field}
                      />
                    </FormControl>
                    {formLoading ? (
                      <div className="flex items-center gap-2 text-xs text-text-tertiary">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        正在加载班级名单...
                      </div>
                    ) : null}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <DialogFooter>
                <Button type="button" variant="outline" onClick={closeEditor}>
                  取消
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting || formLoading}>
                  {form.formState.isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  保存
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>

    <ConfirmDialog
      open={confirmState !== null}
      onOpenChange={(open) => {
        if (!open && !deletingRef.current) setConfirmState(null);
      }}
      title="删除班级"
      description={confirmState?.message ?? ''}
      confirmText="删除"
      variant="destructive"
      loading={deleting}
      onConfirm={async () => {
        if (confirmState) {
          await confirmState.onOk();
        }
      }}
    />
    </>
  );
};

export default DianmingManager;
