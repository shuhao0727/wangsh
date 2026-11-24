import React, { useCallback, useEffect, useState } from "react";
import { Edit3, Loader2, Plus, RefreshCw, Search, ShieldPlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { showMessage } from "@/lib/toast";
import {
  itExamApi,
  type AdminQuestionUpsertPayload,
  type ExamAdminQuestion,
} from "@/services/it/exam";
import { extractErrorMessage, getSectionLabel } from "@/pages/ITTechnology/itExam/utils";

const QuestionBankTab: React.FC = () => {
  const [sectionFilter, setSectionFilter] = useState("");
  const [qTypeFilter, setQTypeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<ExamAdminQuestion[]>([]);
  const [loading, setLoading] = useState(false);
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

  const [whitelistTarget, setWhitelistTarget] = useState<ExamAdminQuestion | null>(null);
  const [wlText, setWlText] = useState("");
  const [wlBlankIdx, setWlBlankIdx] = useState(1);
  const [wlSubNum, setWlSubNum] = useState(1);
  const [wlSaving, setWlSaving] = useState(false);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await itExamApi.listAdminQuestions({
        section_type: sectionFilter || undefined,
        question_type: qTypeFilter || undefined,
        search: search.trim() || undefined,
        page,
        size: 15,
      });
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "加载题库失败"));
    } finally {
      setLoading(false);
    }
  }, [sectionFilter, qTypeFilter, search, page]);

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
    if (!deleteTarget) return;
    try {
      await itExamApi.deleteAdminQuestion(deleteTarget.id);
      showMessage.success("题目已删除");
      setDeleteTarget(null);
      void loadQuestions();
    } catch (err) {
      showMessage.error(extractErrorMessage(err, "删除题目失败"));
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

  const totalPages = Math.max(1, Math.ceil(total / 15));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="按板块筛选题目"
            value={sectionFilter}
            onChange={(e) => {
              setSectionFilter(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-border-secondary bg-surface px-2.5 text-xs"
          >
            <option value="">全部三大题库</option>
            <option value="choice">选择题库</option>
            <option value="operation">操作题库</option>
            <option value="comprehensive">综合分析题库</option>
          </select>

          <select
            aria-label="按题型筛选题目"
            value={qTypeFilter}
            onChange={(e) => {
              setQTypeFilter(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-border-secondary bg-surface px-2.5 text-xs"
          >
            <option value="">全部题型</option>
            <option value="single">单选题</option>
            <option value="op_python">Python 编程填空</option>
            <option value="op_excel">WPS/Excel 表格</option>
            <option value="op_access">Access 数据库</option>
            <option value="composite">综合分析复合题</option>
          </select>

          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-tertiary" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="搜索标题或题干..."
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={resyncing} onClick={() => void handleResync()}>
            <RefreshCw className={"mr-1.5 h-3.5 w-3.5 " + (resyncing ? "animate-spin" : "")} />
            同步种子题库
          </Button>
          <Button size="sm" onClick={() => openEditor()}>
            <Plus className="mr-1 h-3.5 w-3.5" />
            录入新母题
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-text-tertiary">加载题库中...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border-secondary bg-[var(--ws-color-workspace-muted)] text-text-secondary">
                <th className="px-3 py-2.5 font-medium">ID</th>
                <th className="px-3 py-2.5 font-medium">题型 / 分值</th>
                <th className="px-3 py-2.5 font-medium">标题与出处</th>
                <th className="px-3 py-2.5 font-medium">常考知识点</th>
                <th className="px-3 py-2.5 font-medium">真题频次</th>
                <th className="px-3 py-2.5 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-secondary">
              {items.map((item) => {
                const canWhitelist = item.question_type === "op_python" || item.section_type === "comprehensive";
                return (
                  <tr key={item.id} className="hover:bg-[var(--ws-color-workspace-muted)]">
                    <td className="px-3 py-2.5 font-mono text-text-tertiary">#{item.id}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className="rounded bg-[var(--ws-color-surface-2)] px-1.5 py-0.5 font-medium text-primary">
                        {getSectionLabel(item.section_type, item.question_type)}
                      </span>
                      <span className="ml-1.5 text-text-tertiary">{item.score}分</span>
                    </td>
                    <td className="max-w-md px-3 py-2.5">
                      <div className="truncate font-medium text-text-base">{item.title}</div>
                      {item.source_refs?.length > 0 && (
                        <div className="mt-0.5 truncate text-text-tertiary">
                          出处：{item.source_refs.slice(0, 4).join("、")}
                          {item.source_refs.length > 4 ? " 等" : ""}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-text-secondary">{item.knowledge_tag || "-"}</td>
                    <td className="px-3 py-2.5 font-semibold text-primary">×{item.appear_count}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1">
                        {canWhitelist && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs text-primary"
                            title="沉淀等价答案/同义词白名单"
                            onClick={() => {
                              setWhitelistTarget(item);
                              setWlText("");
                              setWlBlankIdx(1);
                              setWlSubNum(1);
                            }}
                          >
                            <ShieldPlus className="mr-1 h-3.5 w-3.5" />
                            白名单
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="编辑题目"
                          className="h-7 px-2 text-xs"
                          onClick={() => openEditor(item)}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="删除题目"
                          className="h-7 px-2 text-xs text-destructive"
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-text-tertiary">
                    当前筛选条件下暂无母题
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between pt-2 text-xs text-text-tertiary">
        <span>
          共 {total} 道去重母题 · 第 {page} / {totalPages} 页
        </span>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            上一页
          </Button>
          <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            下一页
          </Button>
        </div>
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">{editing ? "编辑母题 #" + editing.id : "录入新母题（自动指纹去重）"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="text-text-secondary">所属板块</label>
                <select
                  value={formSection}
                  onChange={(e) => setFormSection(e.target.value as "choice" | "operation" | "comprehensive")}
                  className="h-8 w-full rounded-md border border-border-secondary bg-surface px-2"
                >
                  <option value="choice">选择题</option>
                  <option value="operation">操作题</option>
                  <option value="comprehensive">综合分析</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-text-secondary">具体题型</label>
                <select
                  value={formQType}
                  onChange={(e) =>
                    setFormQType(e.target.value as "single" | "op_python" | "op_excel" | "op_access" | "composite")
                  }
                  className="h-8 w-full rounded-md border border-border-secondary bg-surface px-2"
                >
                  <option value="single">single (单选)</option>
                  <option value="op_python">op_python</option>
                  <option value="op_excel">op_excel</option>
                  <option value="op_access">op_access</option>
                  <option value="composite">composite</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-text-secondary">分值</label>
                <Input type="number" className="h-8 text-xs" value={formScore} onChange={(e) => setFormScore(Number(e.target.value))} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-text-secondary">题目标题</label>
                <Input className="h-8 text-xs" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-text-secondary">知识点标签</label>
                <Input className="h-8 text-xs" value={formTag} onChange={(e) => setFormTag(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-text-secondary">题干 Markdown / HTML</label>
              <Textarea rows={4} className="text-xs" value={formStem} onChange={(e) => setFormStem(e.target.value)} />
            </div>

            {formQType === "op_python" && (
              <div className="space-y-1">
                <label className="text-text-secondary">Python 代码骨架（含 ①②③）</label>
                <Textarea rows={5} className="font-mono text-xs" value={formCode} onChange={(e) => setFormCode(e.target.value)} />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-text-secondary">选项 / 子题 JSON</label>
                <Textarea rows={5} className="font-mono text-xs" value={formOptionsStr} onChange={(e) => setFormOptionsStr(e.target.value)} />
              </div>
              <div className="space-y-1">
                <label className="text-text-secondary">标准答案与白名单 JSON</label>
                <Textarea rows={5} className="font-mono text-xs" value={formAnswerStr} onChange={(e) => setFormAnswerStr(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-text-secondary">解析讲解 Markdown</label>
              <Textarea rows={3} className="text-xs" value={formAnalysis} onChange={(e) => setFormAnalysis(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setEditOpen(false)}>取消</Button>
            <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
              {saving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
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
              题目：<strong>{whitelistTarget?.title}</strong>。加入白名单后，后续学生提交相同写法将由规则引擎毫秒级直判满分，不再消耗 AI Token。
            </p>
            <div className="grid grid-cols-2 gap-2">
              {whitelistTarget?.section_type === "comprehensive" && (
                <div className="space-y-1">
                  <label className="text-text-secondary">子题序号</label>
                  <Input
                    type="number"
                    min={1}
                    className="h-8 text-xs"
                    value={wlSubNum}
                    onChange={(e) => setWlSubNum(Math.max(1, Number(e.target.value)))}
                  />
                </div>
              )}
              <div className="space-y-1">
                <label className="text-text-secondary">空位序号（1 对应 ①）</label>
                <Input
                  type="number"
                  min={1}
                  className="h-8 text-xs"
                  value={wlBlankIdx}
                  onChange={(e) => setWlBlankIdx(Math.max(1, Number(e.target.value)))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-text-secondary">等价代码或同义词答案</label>
              <Input
                className="font-mono text-xs"
                placeholder="例如：not (t % 30) 或 硬件防火墙"
                value={wlText}
                onChange={(e) => setWlText(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setWhitelistTarget(null)}>取消</Button>
            <Button size="sm" disabled={wlSaving} onClick={() => void handleAcceptWhitelist()}>
              {wlSaving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              沉淀入白名单
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteTarget !== null} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除母题「{deleteTarget?.title}」？</AlertDialogTitle>
            <AlertDialogDescription>
              删除后该题将同时从关联的固定模拟套卷清单中移除，此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleDelete()}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default QuestionBankTab;
