import { useCallback, useEffect, useMemo, useRef, useState, type FC } from "react";
import { Link } from "react-router-dom";
import {
  Eye,
  GitBranch,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Wrench,
} from "lucide-react";
import { showMessage } from "@/lib/toast";
import useAuth from "@hooks/useAuth";
import { useDebounce } from "@hooks/useDebounce";
import {
  AdminFilterBar,
  AdminPage,
  AdminTablePanel,
} from "@components/Admin";
import { ADMIN_ROLES, canAccessRoles } from "@components/Auth/roleAccess";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  typstCategoriesApi,
  typstNotesApi,
  type TypstNoteListItem,
} from "@services";
import EditMetadataDialog, { type MetadataSavePayload } from "./components/EditMetadataDialog";
import GithubSyncDialog from "./components/GithubSyncDialog";

const ALL_VALUE = "__all__";
const COMPILE_POLL_INTERVAL_MS = 1000;
const COMPILE_POLL_MAX_ATTEMPTS = 90;

function extractErrDetail(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  const msg = (err as { message?: string })?.message;
  return msg || fallback;
}

const AdminInformatics: FC = () => {
  const { user } = useAuth();
  const canSyncGithub = canAccessRoles(user?.role_code, ADMIN_ROLES);

  const [notes, setNotes] = useState<TypstNoteListItem[]>([]);
  const [explicitCategories, setExplicitCategories] = useState<string[]>([]);
  const [discoveredCategories, setDiscoveredCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 260);
  const [categoryFilter, setCategoryFilter] = useState(ALL_VALUE);
  const [publishFilter, setPublishFilter] = useState<"all" | "published" | "draft">("all");

  const [syncOpen, setSyncOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<TypstNoteListItem | null>(null);
  const [savingMetadata, setSavingMetadata] = useState(false);
  const [deletingNote, setDeletingNote] = useState<TypstNoteListItem | null>(null);
  const [compilingIds, setCompilingIds] = useState<Set<number>>(() => new Set());

  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadNotesAndCategories = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setLoadError(false);
    try {
      const hasQueryFilter = Boolean(debouncedSearch.trim()) || categoryFilter !== ALL_VALUE;
      const [noteRows, catRows] = await Promise.all([
        typstNotesApi.list({
          limit: 500,
          search: debouncedSearch.trim() || undefined,
          category: categoryFilter !== ALL_VALUE ? categoryFilter : undefined,
        }),
        typstCategoriesApi.list().catch(() => []),
      ]);
      if (!mountedRef.current || loadSeqRef.current !== seq) return;
      setNotes(noteRows);
      setExplicitCategories(
        catRows.map((c) => (c.path || "").trim()).filter(Boolean),
      );
      const noteCats = noteRows.map((n) => (n.category_path || "").trim()).filter(Boolean);
      setDiscoveredCategories((prev) =>
        hasQueryFilter ? Array.from(new Set([...prev, ...noteCats])) : noteCats,
      );
    } catch (err) {
      if (!mountedRef.current || loadSeqRef.current !== seq) return;
      setLoadError(true);
      showMessage.error(extractErrDetail(err, "加载讲义列表失败"));
    } finally {
      if (mountedRef.current && loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [categoryFilter, debouncedSearch]);

  useEffect(() => {
    void loadNotesAndCategories();
  }, [loadNotesAndCategories]);

  const categoryOptions = useMemo(() => {
    const merged = new Set<string>([...explicitCategories, ...discoveredCategories]);
    return Array.from(merged).sort((a, b) => a.localeCompare(b, "zh-Hans-CN"));
  }, [discoveredCategories, explicitCategories]);

  const visibleNotes = useMemo(() => {
    if (publishFilter === "all") return notes;
    const wantPublished = publishFilter === "published";
    return notes.filter((n) => Boolean(n.published) === wantPublished);
  }, [notes, publishFilter]);

  const handleTogglePublished = async (note: TypstNoteListItem, nextPublished: boolean) => {
    setNotes((prev) =>
      prev.map((item) => (item.id === note.id ? { ...item, published: nextPublished } : item)),
    );
    try {
      await typstNotesApi.update(note.id, { published: nextPublished });
      showMessage.success(nextPublished ? "已发布讲义" : "已取消发布");
    } catch (err) {
      setNotes((prev) =>
        prev.map((item) => (item.id === note.id ? { ...item, published: note.published } : item)),
      );
      showMessage.error(extractErrDetail(err, "更新发布状态失败"));
    }
  };

  const handleSaveMetadata = async (noteId: number, payload: MetadataSavePayload) => {
    setSavingMetadata(true);
    try {
      await typstNotesApi.update(noteId, payload);
      showMessage.success("讲义元数据已更新");
      setEditingNote(null);
      await loadNotesAndCategories();
    } catch (err) {
      showMessage.error(extractErrDetail(err, "保存失败"));
    } finally {
      setSavingMetadata(false);
    }
  };

  const handleDeleteNote = async () => {
    if (!deletingNote) return;
    const target = deletingNote;
    setDeletingNote(null);
    try {
      await typstNotesApi.remove(target.id);
      showMessage.success(`已删除「${target.title}」`);
      await loadNotesAndCategories();
    } catch (err) {
      showMessage.error(extractErrDetail(err, "删除讲义失败"));
    }
  };

  const markCompiling = (id: number, active: boolean) => {
    setCompilingIds((prev) => {
      const next = new Set(prev);
      if (active) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleRecompile = async (note: TypstNoteListItem) => {
    markCompiling(note.id, true);
    try {
      let jobId: string | null = null;
      try {
        const res = await typstNotesApi.compilePdfAsync(note.id);
        jobId = res.job_id;
      } catch (asyncErr) {
        const status = (asyncErr as { response?: { status?: number } })?.response?.status;
        if (status === 400) {
          await typstNotesApi.compilePdf(note.id);
          showMessage.success(`「${note.title}」编译完成`);
          await loadNotesAndCategories();
          return;
        }
        throw asyncErr;
      }

      for (let attempt = 0; attempt < COMPILE_POLL_MAX_ATTEMPTS; attempt += 1) {
        if (!mountedRef.current) return;
        await new Promise((r) => window.setTimeout(r, COMPILE_POLL_INTERVAL_MS));
        const job = await typstNotesApi.getCompileJob(jobId);
        if (job?.state === "SUCCESS") {
          showMessage.success(`「${note.title}」编译完成`);
          await loadNotesAndCategories();
          return;
        }
        if (job?.state === "FAILURE" || job?.state === "REVOKED") {
          throw new Error(job?.error || (job?.state === "REVOKED" ? "编译任务已取消" : "异步编译失败"));
        }
      }
      throw new Error("编译超时，请稍后刷新状态");
    } catch (err) {
      showMessage.error(extractErrDetail(err, "Typst 编译失败"));
    } finally {
      if (mountedRef.current) markCompiling(note.id, false);
    }
  };

  const hasFilters = Boolean(search.trim()) || categoryFilter !== ALL_VALUE || publishFilter !== "all";

  return (
    <AdminPage>
      <AdminFilterBar
        searchSlot={
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索标题、分类或正文…"
              aria-label="搜索讲义"
              className="pl-8"
            />
          </div>
        }
        filterSlot={
          <>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-44" aria-label="按分类筛选">
                <SelectValue placeholder="全部分类" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_VALUE}>全部分类</SelectItem>
                {categoryOptions.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={publishFilter} onValueChange={(v) => setPublishFilter(v as typeof publishFilter)}>
              <SelectTrigger className="w-32" aria-label="按发布状态筛选">
                <SelectValue placeholder="全部状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                <SelectItem value="published">已发布</SelectItem>
                <SelectItem value="draft">未发布</SelectItem>
              </SelectContent>
            </Select>
          </>
        }
        actionSlot={
          <>
            {canSyncGithub ? (
              <Button type="button" size="sm" onClick={() => setSyncOpen(true)}>
                <GitBranch className="mr-1.5 h-3.5 w-3.5" />
                GitHub 同步
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadNotesAndCategories()}
              disabled={loading}
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              刷新
            </Button>
          </>
        }
      />

      <AdminTablePanel
        title="信息学竞赛讲义运营台"
        loading={loading}
        error={loadError}
        onRetry={() => void loadNotesAndCategories()}
        isEmpty={!hasFilters && visibleNotes.length === 0}
        emptyDescription="暂无讲义，请点击右上角 GitHub 同步拉取仓库章节"
        noResults={hasFilters && visibleNotes.length === 0}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>讲义标题 / 来源</TableHead>
              <TableHead>分类</TableHead>
              <TableHead>发布</TableHead>
              <TableHead>PDF 缓存状态</TableHead>
              <TableHead>最近编译</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleNotes.map((note) => {
              const compiling = compilingIds.has(note.id);
              return (
                <TableRow key={note.id}>
                  <TableCell>
                    <div className="font-medium text-text-base">{note.title}</div>
                    {note.source_path ? (
                      <div className="text-xs text-text-tertiary">{note.source_path}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-sm text-text-secondary">
                    {note.category_path || "未分类"}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={Boolean(note.published)}
                      onCheckedChange={(checked) => void handleTogglePublished(note, checked)}
                      aria-label={`切换 ${note.title} 发布状态`}
                    />
                  </TableCell>
                  <TableCell>
                    <Badge variant={note.pdf_ready ? "default" : "secondary"}>
                      {note.pdf_ready ? "已就绪" : "待编译"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-text-secondary">
                    {note.compiled_at
                      ? new Date(note.compiled_at).toLocaleString("zh-CN")
                      : "未生成"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleRecompile(note)}
                        disabled={compiling}
                        title="重新编译 PDF"
                      >
                        {compiling ? (
                          <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Wrench className="mr-1 h-3.5 w-3.5" />
                        )}
                        重编
                      </Button>
                      {note.published ? (
                        <Button asChild variant="ghost" size="sm" title="在前台阅读空间预览">
                          <Link to={`/informatics?note=${note.id}`}>
                            <Eye className="mr-1 h-3.5 w-3.5" />
                            预览
                          </Link>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled
                          title="未发布讲义暂不可在前台预览"
                        >
                          <Eye className="mr-1 h-3.5 w-3.5" />
                          预览
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditingNote(note)}
                        title="编辑元数据"
                      >
                        <Pencil className="mr-1 h-3.5 w-3.5" />
                        编辑
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeletingNote(note)}
                        title="删除讲义"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[var(--ws-color-error)]" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </AdminTablePanel>

      <GithubSyncDialog
        open={syncOpen}
        onOpenChange={setSyncOpen}
        onSyncCompleted={() => void loadNotesAndCategories()}
      />

      <EditMetadataDialog
        note={editingNote}
        saving={savingMetadata}
        onClose={() => setEditingNote(null)}
        onSave={handleSaveMetadata}
      />

      <AlertDialog
        open={Boolean(deletingNote)}
        onOpenChange={(open) => {
          if (!open) setDeletingNote(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除讲义？</AlertDialogTitle>
            <AlertDialogDescription>
              将软删除「{deletingNote?.title}」，并停止 GitHub 同步自动覆盖或重建该条记录。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleDeleteNote()}>
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminPage>
  );
};

export default AdminInformatics;
