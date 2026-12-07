import React, { useCallback, useEffect, useRef, useState } from "react";
import { Edit3, Loader2, Plus, RefreshCw, RotateCcw, Search, ShieldPlus, Trash2, X } from "lucide-react";
import { AdminFilterBar, AdminTablePanel } from "@/components/Admin";
import { ConfirmDialog } from "@/components/Common/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { DataTablePagination } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { showMessage } from "@/lib/toast";
import {
  itExamApi,
  type AdminQuestionUpsertPayload,
  type ExamAdminQuestion,
} from "@/services/it/exam";
import { extractErrorMessage, getSectionLabel } from "@/pages/ITTechnology/itExam/utils";

const ALL_FILTER_VALUE = "__all__";

const QuestionBankTab: React.FC = () => {
  const [sectionFilter, setSectionFilter] = useState("");
  const [qTypeFilter, setQTypeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<ExamAdminQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resyncing, setResyncing] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<ExamAdminQuestion | null>(null);
  const [saving, setSaving] = useState(false);
  const [formSection, setFormSection] = useState<"choice" | "operation" | "comprehensive">("choice");
  const [formQType, setFormQType] = useState<"single" | "op_python" | "op_excel" | "op_access" | "composite">("single");
  const [formTitle, setFormTitle] = useState("");
  const [formTag, setFormTag] = useState("");
  const [formScore, setFormScore] = useState(2);
  const [formStem, setFormStem] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formOptionsStr, setFormOptionsStr] = useState("[]");
  const [formAnswerStr, setFormAnswerStr] = useState('{"answer": "A"}');
  const [formAnalysis, setFormAnalysis] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<ExamAdminQuestion | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  const [whitelistTarget, setWhitelistTarget] = useState<ExamAdminQuestion | null>(null);
  const [wlText, setWlText] = useState("");
  const [wlBlankIdx, setWlBlankIdx] = useState(1);
  const [wlSubNum, setWlSubNum] = useState(1);
  const [wlSaving, setWlSaving] = useState(false);

  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, debouncedSearch]);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await itExamApi.listAdminQuestions({
        section_type: sectionFilter || undefined,
        question_type: qTypeFilter || undefined,
        search: debouncedSearch || undefined,
        page,
        size: pageSize,
      });
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      const msg = extractErrorMessage(err, "加载题库失败");
      setError(msg);
      showMessage.error(msg);
    } finally {
      setLoading(false);
    }
  }, [sectionFilter, qTypeFilter, debouncedSearch, page, pageSize]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  const handleResync = async () => {
    setResyncing(true);
    try {
      const res = await itExamApi.resyncSeed();
      showMessage.success(
        "种子题库已同步（新增 " +
          (res.added_questions ?? 0) +
          "，更新 " +
          (res.updated_questions ?? 0) +
          "）",
      );
      void loadQuestions();
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "重新同步种子题库失败"));
    } finally {
      setResyncing(false);
    }
  };

  const openEditor = (item?: ExamAdminQuestion) => {
    if (item) {
      setEditing(item);
      setFormSection(item.section_type);
      setFormQType(item.question_type);
      setFormTitle(item.title);
      setFormTag(item.knowledge_tag || "");
      setFormScore(item.score);
      setFormStem(item.stem_md);
      setFormCode(item.code_template || "");
      setFormOptionsStr(JSON.stringify(item.options_json ?? [], null, 2));
      setFormAnswerStr(JSON.stringify(item.answer_json ?? {}, null, 2));
      setFormAnalysis(item.analysis_md || "");
    } else {
      setEditing(null);
      setFormSection("choice");
      setFormQType("single");
      setFormTitle("");
      setFormTag("网络基础");
      setFormScore(2);
      setFormStem("");
      setFormCode("");
      setFormOptionsStr(
        JSON.stringify(
          [
            { label: "A", text: "" },
            { label: "B", text: "" },
            { label: "C", text: "" },
            { label: "D", text: "" },
          ],
          null,
          2,
        ),
      );
      setFormAnswerStr('{"answer": "A"}');
      setFormAnalysis("");
    }
    setEditOpen(true);
  };

  const handleSave = async () => {
    if (!formTitle.trim() || !formStem.trim()) {
      showMessage.warning("请填写题目标题与题干内容");
      return;
    }
    let parsedOptions: unknown = null;
    let parsedAnswer: unknown = {};
    try {
      parsedOptions = formOptionsStr.trim() ? JSON.parse(formOptionsStr) : null;
      parsedAnswer = formAnswerStr.trim() ? JSON.parse(formAnswerStr) : {};
    } catch {
      showMessage.error("选项 JSON 或标准答案 JSON 格式有误");
      return;
    }

    const payload: AdminQuestionUpsertPayload = {
      section_type: formSection,
      question_type: formQType,
      title: formTitle.trim(),
      knowledge_tag: formTag.trim() || null,
      difficulty: editing?.difficulty ?? 2,
      score: Math.max(1, Number(formScore) || 2),
      stem_md: formStem,
      code_template: formCode.trim() || null,
      options_json: parsedOptions,
      answer_json: parsedAnswer,
      grading_rubric_json: editing?.grading_rubric_json ?? undefined,
      analysis_md: formAnalysis || null,
      is_active: editing?.is_active ?? true,
    };

    setSaving(true);
    try {
      if (editing) {
        await itExamApi.updateAdminQuestion(editing.id, payload);
        showMessage.success("题目已更新");
      } else {
        const res = await itExamApi.createAdminQuestion(payload);
        showMessage.success(res.deduplicated ? "检测到内容指纹重复，已合并出现频次" : "新母题已入库");
      }
      setEditOpen(false);
      void loadQuestions();
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "保存题目失败"));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await itExamApi.deleteAdminQuestion(deleteTarget.id);
      showMessage.success("题目已删除");
      setDeleteTarget(null);
      void loadQuestions();
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "删除题目失败"));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const handleAcceptWhitelist = async () => {
    if (!whitelistTarget || !wlText.trim()) {
      showMessage.warning("请输入要沉淀到白名单的等价写法或同义词");
      return;
    }
    setWlSaving(true);
    try {
      await itExamApi.acceptWhitelistAnswer(whitelistTarget.id, {
        answer_text: wlText.trim(),
        blank_index: wlBlankIdx,
        sub_number: whitelistTarget.section_type === "comprehensive" ? wlSubNum : undefined,
      });
      showMessage.success("已沉淀入本题白名单，后续学生写该答案将毫秒级直判满分");
      setWhitelistTarget(null);
      setWlText("");
      void loadQuestions();
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "沉淀白名单失败"));
    } finally {
      setWlSaving(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = Boolean(sectionFilter || qTypeFilter || search.trim() || debouncedSearch);

  const getTypeBadgeClass = (qType: ExamAdminQuestion["question_type"]) => {
    switch (qType) {
      case "single":
        return "bg-[var(--ws-color-indigo-soft)] text-[var(--ws-color-indigo)]";
      case "op_python":
        return "bg-primary-soft text-primary";
      case "op_excel":
        return "bg-success-soft text-success";
      case "op_access":
        return "bg-warning-soft text-warning";
      case "composite":
        return "bg-[var(--ws-color-violet-soft)] text-[var(--ws-color-violet)]";
      default:
        return "bg-[var(--ws-color-surface-2)] text-text-secondary";
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <AdminTablePanel
        ariaLabel="会考去重母题列表"
        loading={loading}
        error={Boolean(error)}
        errorDescription={error || "请稍后重试"}
        onRetry={() => void loadQuestions()}
        isEmpty={!loading && !error && items.length === 0 && !hasFilters}
        emptyDescription="暂无题库母题"
        noResults={!loading && !error && items.length === 0 && hasFilters}
        noResultsDescription="当前筛选条件下暂无匹配母题"
        filters={
          <AdminFilterBar className="w-full justify-between">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <Select
                value={sectionFilter || ALL_FILTER_VALUE}
                onValueChange={(value) => {
                  setSectionFilter(value === ALL_FILTER_VALUE ? "" : value);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="按板块筛选题目" className="h-[var(--ws-control-height)] w-40 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER_VALUE}>全部三大题库</SelectItem>
                  <SelectItem value="choice">选择题库</SelectItem>
                  <SelectItem value="operation">操作题库</SelectItem>
                  <SelectItem value="comprehensive">综合分析题库</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={qTypeFilter || ALL_FILTER_VALUE}
                onValueChange={(value) => {
                  setQTypeFilter(value === ALL_FILTER_VALUE ? "" : value);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="按题型筛选题目" className="h-[var(--ws-control-height)] w-44 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_FILTER_VALUE}>全部题型</SelectItem>
                  <SelectItem value="single">单选题</SelectItem>
                  <SelectItem value="op_python">Python 编程填空</SelectItem>
                  <SelectItem value="op_excel">WPS/Excel 表格</SelectItem>
                  <SelectItem value="op_access">Access 数据库</SelectItem>
                  <SelectItem value="composite">综合分析复合题</SelectItem>
                </SelectContent>
              </Select>

              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary"
                  aria-hidden="true"
                />
                <Input
                  aria-label="搜索标题或题干"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索标题或题干..."
                  className={
                    search
                      ? "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] pr-8 text-sm"
                      : "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)] text-sm"
                  }
                />
                {search ? (
                  <button
                    type="button"
                    aria-label="清空搜索关键词"
                    onClick={() => {
                      setSearch("");
                      setDebouncedSearch("");
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              {hasFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-[var(--ws-control-height)] px-2.5 text-text-secondary hover:text-text-base"
                  onClick={() => {
                    setSectionFilter("");
                    setQTypeFilter("");
                    setSearch("");
                    setDebouncedSearch("");
                    setPage(1);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  重置
                </Button>
              ) : null}
            </div>

            <div className="ml-auto flex items-center gap-2">
              <Button
                variant="outline"
                className="h-[var(--ws-control-height)]"
                disabled={resyncing}
                onClick={() => void handleResync()}
              >
                <RefreshCw className={"h-3.5 w-3.5 " + (resyncing ? "animate-spin" : "")} />
                同步种子题库
              </Button>
              <Button className="h-[var(--ws-control-height)]" onClick={() => openEditor()}>
                <Plus className="h-3.5 w-3.5" />
                录入新母题
              </Button>
            </div>
          </AdminFilterBar>
        }
        pagination={
          total > 0 ? (
            <DataTablePagination
              currentPage={page}
              totalPages={totalPages}
              total={total}
              pageSize={pageSize}
              pageSizeOptions={[15, 20, 50]}
              onPageChange={(nextPage, nextPageSize) => {
                if (nextPageSize && nextPageSize !== pageSize) {
                  setPageSize(nextPageSize);
                  setPage(1);
                  return;
                }
                setPage(Math.max(1, Math.min(totalPages, nextPage)));
              }}
            />
          ) : undefined
        }
      >
        <table className="w-full min-w-[54rem] border-collapse text-left text-sm">
          <thead className="sticky top-0 z-10 bg-[var(--ws-table-header-bg)]">
            <tr className="border-y border-[var(--ws-color-border-secondary)] text-xs font-medium text-text-secondary">
              <th className="w-[4.5rem] px-3 py-2.5 font-medium">ID</th>
              <th className="w-[8.5rem] px-3 py-2.5 font-medium">题型 / 分值</th>
              <th className="px-3 py-2.5 font-medium">标题与出处</th>
              <th className="w-[15rem] px-3 py-2.5 font-medium">常考知识点</th>
              <th className="w-[5.5rem] px-3 py-2.5 font-medium">真题频次</th>
              <th className="w-[8.5rem] px-3 py-2.5 text-right font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ws-color-border-secondary)]">
            {items.map((item) => {
              const canWhitelist = item.question_type === "op_python" || item.section_type === "comprehensive";
              return (
                <tr key={item.id} className="transition-colors hover:bg-[var(--ws-table-row-hover)]">
                  <td className="px-3 py-2 font-mono text-xs text-text-tertiary tabular-nums">#{item.id}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getTypeBadgeClass(item.question_type)}`}>
                      {getSectionLabel(item.section_type, item.question_type)}
                    </span>
                    <span className="ml-1.5 font-mono text-xs text-text-tertiary tabular-nums">{item.score}分</span>
                  </td>
                  <td className="max-w-md px-3 py-2">
                    <div className="truncate font-medium text-text-base" title={item.title}>{item.title}</div>
                    {item.source_refs?.length > 0 && (
                      <div className="mt-0.5 truncate font-mono text-xs text-text-tertiary">
                        出处：{item.source_refs.slice(0, 4).join("、")}
                        {item.source_refs.length > 4 ? " 等" : ""}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-text-secondary">
                    <span className="block max-w-[14rem] truncate" title={item.knowledge_tag || ""}>
                      {item.knowledge_tag || "—"}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center rounded-full bg-primary-soft px-2 py-0.5 font-mono text-xs font-medium text-primary tabular-nums">
                      ×{item.appear_count}
                    </span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-right">
                    <div className="inline-flex items-center gap-0.5">
                      {canWhitelist && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-[var(--ws-control-height-sm)] px-2 text-xs text-primary hover:bg-primary-soft hover:text-primary"
                          title="沉淀等价答案/同义词白名单"
                          onClick={() => {
                            setWhitelistTarget(item);
                            setWlText("");
                            setWlBlankIdx(1);
                            setWlSubNum(1);
                          }}
                        >
                          <ShieldPlus className="h-3.5 w-3.5" />
                          白名单
                        </Button>
                      )}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`编辑题目 #${item.id}`}
                        title={`编辑题目 #${item.id}`}
                        className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]"
                        onClick={() => openEditor(item)}
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`删除题目 #${item.id}`}
                        title={`删除题目 #${item.id}`}
                        className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-error-soft hover:text-destructive"
                        onClick={() => setDeleteTarget(item)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </AdminTablePanel>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">{editing ? "编辑母题 #" + editing.id : "录入新母题（自动指纹去重）"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="qb-form-section" className="text-text-secondary">所属板块</label>
                <Select
                  value={formSection}
                  onValueChange={(value) => setFormSection(value as "choice" | "operation" | "comprehensive")}
                >
                  <SelectTrigger id="qb-form-section" className="h-[var(--ws-control-height)] w-full text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="choice">选择题</SelectItem>
                    <SelectItem value="operation">操作题</SelectItem>
                    <SelectItem value="comprehensive">综合分析</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label htmlFor="qb-form-qtype" className="text-text-secondary">具体题型</label>
                <Select
                  value={formQType}
                  onValueChange={(value) =>
                    setFormQType(value as "single" | "op_python" | "op_excel" | "op_access" | "composite")
                  }
                >
                  <SelectTrigger id="qb-form-qtype" className="h-[var(--ws-control-height)] w-full text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="single">选择题</SelectItem>
                    <SelectItem value="op_python">Python 编程题</SelectItem>
                    <SelectItem value="op_excel">Excel 操作题</SelectItem>
                    <SelectItem value="op_access">Access 操作题</SelectItem>
                    <SelectItem value="composite">综合分析题</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label htmlFor="qb-form-score" className="text-text-secondary">分值</label>
                <Input
                  id="qb-form-score"
                  type="number"
                  className="h-[var(--ws-control-height)] font-mono text-sm tabular-nums"
                  value={formScore}
                  onChange={(e) => setFormScore(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="qb-form-title" className="text-text-secondary">题目标题</label>
                <Input
                  id="qb-form-title"
                  className="h-[var(--ws-control-height)] text-sm"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="qb-form-tag" className="text-text-secondary">知识点标签</label>
                <Input
                  id="qb-form-tag"
                  className="h-[var(--ws-control-height)] text-sm"
                  value={formTag}
                  onChange={(e) => setFormTag(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="qb-form-stem" className="text-text-secondary">题干 Markdown / HTML</label>
              <Textarea id="qb-form-stem" rows={4} className="text-xs" value={formStem} onChange={(e) => setFormStem(e.target.value)} />
            </div>

            {formQType === "op_python" && (
              <div className="space-y-1">
                <label htmlFor="qb-form-code" className="text-text-secondary">Python 代码骨架（含 ①②③）</label>
                <Textarea id="qb-form-code" rows={5} className="font-mono text-xs" value={formCode} onChange={(e) => setFormCode(e.target.value)} />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="qb-form-options" className="text-text-secondary">选项 / 子题 JSON</label>
                <Textarea id="qb-form-options" rows={5} className="font-mono text-xs" value={formOptionsStr} onChange={(e) => setFormOptionsStr(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label htmlFor="qb-form-answer" className="text-text-secondary">标准答案与白名单 JSON</label>
                <Textarea id="qb-form-answer" rows={5} className="font-mono text-xs" value={formAnswerStr} onChange={(e) => setFormAnswerStr(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="qb-form-analysis" className="text-text-secondary">解析讲解 Markdown</label>
              <Textarea id="qb-form-analysis" rows={3} className="text-xs" value={formAnalysis} onChange={(e) => setFormAnalysis(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-[var(--ws-control-height)]" onClick={() => setEditOpen(false)}>取消</Button>
            <Button className="h-[var(--ws-control-height)]" disabled={saving} onClick={() => void handleSave()}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              保存母题
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={whitelistTarget !== null} onOpenChange={(o) => !o && setWhitelistTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">沉淀等价答案至多解白名单</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <p className="text-text-secondary">
              题目：<strong className="font-medium text-text-base">{whitelistTarget?.title}</strong>。加入白名单后，后续学生提交相同写法将由规则引擎毫秒级直判满分，不再消耗 AI Token。
            </p>
            <div className="grid grid-cols-2 gap-2">
              {whitelistTarget?.section_type === "comprehensive" && (
                <div className="space-y-1">
                  <label htmlFor="qb-wl-sub" className="text-text-secondary">子题序号</label>
                  <Input
                    id="qb-wl-sub"
                    type="number"
                    min={1}
                    className="h-[var(--ws-control-height)] font-mono text-sm tabular-nums"
                    value={wlSubNum}
                    onChange={(e) => setWlSubNum(Math.max(1, Number(e.target.value)))}
                  />
                </div>
              )}
              <div className="space-y-1">
                <label htmlFor="qb-wl-blank" className="text-text-secondary">空位序号（1 对应 ①）</label>
                <Input
                  id="qb-wl-blank"
                  type="number"
                  min={1}
                  className="h-[var(--ws-control-height)] font-mono text-sm tabular-nums"
                  value={wlBlankIdx}
                  onChange={(e) => setWlBlankIdx(Math.max(1, Number(e.target.value)))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="qb-wl-text" className="text-text-secondary">等价代码或同义词答案</label>
              <Input
                id="qb-wl-text"
                className="h-[var(--ws-control-height)] font-mono text-sm"
                placeholder="例如：not (t % 30) 或 硬件防火墙"
                value={wlText}
                onChange={(e) => setWlText(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="h-[var(--ws-control-height)]" onClick={() => setWhitelistTarget(null)}>取消</Button>
            <Button className="h-[var(--ws-control-height)]" disabled={wlSaving} onClick={() => void handleAcceptWhitelist()}>
              {wlSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              沉淀入白名单
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deletingRef.current) setDeleteTarget(null);
        }}
        title={deleteTarget ? `确认删除母题「${deleteTarget.title}」？` : "确认删除母题"}
        description="删除后该题将同时从关联的固定模拟套卷清单中移除，此操作不可撤销。"
        confirmText="确认删除"
        variant="destructive"
        loading={deleting}
        onConfirm={handleDelete}
      />
    </div>
  );
};

export default QuestionBankTab;
