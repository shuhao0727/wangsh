/**
 * 测评管理页 - /admin/assessment/:id/questions
 * 三个板块：基本设置 → 固定题 → 自适应知识点题
 */
import { showMessage } from "@/lib/toast";
import React, { useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import {
  type ColumnDef,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import dayjs from "dayjs";
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Eye,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { AdminPage } from "@components/Admin";
import {
  assessmentQuestionApi,
  type AssessmentQuestion,
} from "@services/assessment";
import {
  useAssessmentConfigForEditor,
  useAssessmentQuestions,
  useSaveAssessmentConfig,
  useCreateAssessmentQuestion,
  useUpdateAssessmentQuestion,
  useDeleteAssessmentQuestion,
  useGenerateAssessmentQuestions,
  useAdaptiveKPs,
} from "@hooks/queries/useAssessmentQuery";
import type { AdaptiveKP } from "@hooks/queries/useAssessmentQuery";
import { queryKeys } from "@hooks/queries/queryKeys";
import { useAgentsList } from "@hooks/queries/useAIAgentsQuery";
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
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";

const FILTER_ALL = "__all__";

const TYPE_MAP: Record<
  string,
  { label: string; variant: React.ComponentProps<typeof Badge>["variant"] }
> = {
  choice: { label: "选择题", variant: "info" },
  fill: { label: "填空题", variant: "success" },
  short_answer: { label: "简答题", variant: "warning" },
};

const DIFF_MAP: Record<
  string,
  { label: string; variant: React.ComponentProps<typeof Badge>["variant"] }
> = {
  easy: { label: "简单", variant: "success" },
  medium: { label: "中等", variant: "warning" },
  hard: { label: "困难", variant: "danger" },
};

const GRADE_OPTIONS = [
  "高一",
  "高二",
  "高三",
  "初一",
  "初二",
  "初三",
  "七年级",
  "八年级",
  "九年级",
];

type QuestionType = "choice" | "fill" | "short_answer";
type Difficulty = "easy" | "medium" | "hard";

type ConfigDraft = {
  title: string;
  grade: string;
  total_score: number;
  available_start: string;
  available_end: string;
  agent_id: string;
  knowledge_points: string;
  teaching_objectives: string;
  ai_prompt: string;
};

type QuestionDraft = {
  question_type: QuestionType;
  content: string;
  options_A: string;
  options_B: string;
  options_C: string;
  options_D: string;
  correct_answer: string;
  score: number;
  difficulty: Difficulty;
  knowledge_point: string;
  explanation: string;
};

type GenerateDraft = {
  count: number;
  question_type: "" | QuestionType;
  difficulty: "" | Difficulty;
  knowledge_points_text: string;
};

const initialConfigDraft: ConfigDraft = {
  title: "",
  grade: "",
  total_score: 100,
  available_start: "",
  available_end: "",
  agent_id: "",
  knowledge_points: "",
  teaching_objectives: "",
  ai_prompt: "",
};

const initialQuestionDraft: QuestionDraft = {
  question_type: "choice",
  content: "",
  options_A: "",
  options_B: "",
  options_C: "",
  options_D: "",
  correct_answer: "",
  score: 10,
  difficulty: "medium",
  knowledge_point: "",
  explanation: "",
};

const initialGenerateDraft: GenerateDraft = {
  count: 5,
  question_type: "",
  difficulty: "",
  knowledge_points_text: "",
};

const toDateTimeLocal = (value: string | null | undefined) => {
  if (!value) return "";
  const d = dayjs(value);
  if (!d.isValid()) return "";
  return d.format("YYYY-MM-DDTHH:mm");
};

const parseKnowledgePoints = (value: string | null | undefined) => {
  if (!value) return "";
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.filter((item) => typeof item === "string").join("、");
    }
  } catch {}
  return "";
};

const parseOptionsRecord = (value: string | null) => {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
};

const parseOptionsList = (value: string | null) => {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed as string[];
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {}
  return null;
};

const asPositiveNumber = (value: string, fallback: number) => {
  const next = Number(value);
  if (!Number.isFinite(next)) return fallback;
  return next;
};

const QuestionsPage: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const configId = Number(id);
  const queryClient = useQueryClient();

  const [configDraft, setConfigDraft] = useState<ConfigDraft>(initialConfigDraft);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [filterType, setFilterType] = useState<string | undefined>();
  const [filterDiff, setFilterDiff] = useState<string | undefined>();

  const [questionDialogOpen, setQuestionDialogOpen] = useState(false);
  const [editingQ, setEditingQ] = useState<AssessmentQuestion | null>(null);
  const [questionDraft, setQuestionDraft] = useState<QuestionDraft>(initialQuestionDraft);
  const [qSaving, setQSaving] = useState(false);
  const [previewQ, setPreviewQ] = useState<AssessmentQuestion | null>(null);

  const [confirmState, setConfirmState] = useState<{ message: string; onOk: () => void } | null>(null);

  const [generating, setGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState(0);
  const [genDialogOpen, setGenDialogOpen] = useState(false);
  const [genDraft, setGenDraft] = useState<GenerateDraft>(initialGenerateDraft);

  const [adaptiveKPs, setAdaptiveKPs] = useState<AdaptiveKP[]>([]);
  const [adaptiveLoading, setAdaptiveLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [batchDeleting, setBatchDeleting] = useState(false);

  // ── TanStack Query hooks ──

  const configIdValid = Number.isFinite(configId) && configId > 0 ? configId : null;

  const {
    data: configData,
    isLoading: configLoading,
    isError: configError,
    refetch: refetchConfig,
  } = useAssessmentConfigForEditor(configIdValid);

  const {
    data: questionsData,
    isLoading: questionsLoading,
  } = useAssessmentQuestions(configIdValid, {
    page,
    pageSize,
    question_type: filterType,
    difficulty: filterDiff,
  });
  const { data: fetchedAdaptiveKPs } = useAdaptiveKPs(configIdValid);

  const { data: agentsData } = useAgentsList({ page: 1, pageSize: 100 });

  const saveConfigMutation = useSaveAssessmentConfig();
  const createQuestionMutation = useCreateAssessmentQuestion();
  const updateQuestionMutation = useUpdateAssessmentQuestion();
  const deleteQuestionMutation = useDeleteAssessmentQuestion();
  const generateQuestionsMutation = useGenerateAssessmentQuestions();

  const agents = agentsData?.items ?? [];
  const items = useMemo(() => {
    if (!questionsData?.items) return [];
    return questionsData.items.filter((q: AssessmentQuestion) => q.mode !== "adaptive");
  }, [questionsData?.items]);
  const hasFilters = Boolean(filterType || filterDiff);
  const rawTotal = questionsData?.total ?? 0;
  const total = useMemo(() => {
    if (!questionsData) return 0;
    const rawItemsCount = questionsData.items?.length ?? 0;
    if (page === 1 && rawItemsCount >= rawTotal) {
      return items.length;
    }
    if (!hasFilters && adaptiveKPs.length > 0) {
      return Math.max(items.length, rawTotal - adaptiveKPs.length);
    }
    return rawTotal;
  }, [adaptiveKPs.length, hasFilters, items.length, page, questionsData, rawTotal]);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const fixedScoreSum = useMemo(
    () => items.reduce((sum, q) => sum + (Number.isFinite(q.score) ? q.score : 0), 0),
    [items],
  );
  const adaptiveScoreSum = useMemo(
    () => adaptiveKPs.reduce((sum, kp) => sum + (Number.isFinite(kp.score) ? kp.score : 0), 0),
    [adaptiveKPs],
  );
  const configuredScore = fixedScoreSum + adaptiveScoreSum;

  const syncedConfigSnapshot = useMemo<ConfigDraft | null>(() => {
    if (!configData) return null;
    return {
      title: configData.title || "",
      grade: configData.grade || "",
      total_score: configData.total_score || 100,
      available_start: toDateTimeLocal(configData.available_start),
      available_end: toDateTimeLocal(configData.available_end),
      agent_id: configData.agent_id ? String(configData.agent_id) : "",
      knowledge_points: parseKnowledgePoints(configData.knowledge_points),
      teaching_objectives: configData.teaching_objectives || "",
      ai_prompt: configData.ai_prompt || "",
    };
  }, [configData]);

  const isConfigDirty = useMemo(() => {
    if (!syncedConfigSnapshot) return false;
    return (
      configDraft.title !== syncedConfigSnapshot.title ||
      configDraft.grade !== syncedConfigSnapshot.grade ||
      configDraft.total_score !== syncedConfigSnapshot.total_score ||
      configDraft.available_start !== syncedConfigSnapshot.available_start ||
      configDraft.available_end !== syncedConfigSnapshot.available_end ||
      configDraft.agent_id !== syncedConfigSnapshot.agent_id ||
      configDraft.knowledge_points !== syncedConfigSnapshot.knowledge_points ||
      configDraft.teaching_objectives !== syncedConfigSnapshot.teaching_objectives ||
      configDraft.ai_prompt !== syncedConfigSnapshot.ai_prompt
    );
  }, [configDraft, syncedConfigSnapshot]);

  // Sync config draft from fetched config data
  useEffect(() => {
    if (syncedConfigSnapshot) {
      setConfigDraft(syncedConfigSnapshot);
    }
  }, [syncedConfigSnapshot]);

  // Prune selection when current page items change
  useEffect(() => {
    const validIds = new Set(items.map((item) => item.id));
    setSelectedIds((prev) => {
      const next = prev.filter((itemId) => validIds.has(itemId));
      return next.length === prev.length ? prev : next;
    });
  }, [items]);

  // Sync adaptive KPs from the dedicated adaptive query, not the paginated fixed-question list.
  useEffect(() => {
    if (fetchedAdaptiveKPs) {
      setAdaptiveKPs(fetchedAdaptiveKPs);
    }
  }, [fetchedAdaptiveKPs]);

  const handleSaveConfig = () => {
    if (!configDraft.title.trim()) {
      showMessage.warning("请输入标题");
      return;
    }
    if (!configDraft.agent_id) {
      showMessage.warning("请选择智能体");
      return;
    }
    const kpStr = configDraft.knowledge_points.trim();
    const kps = kpStr ? kpStr.split(/[,，、\s]+/).filter(Boolean) : [];
    saveConfigMutation.mutate(
      {
        id: configId,
        data: {
          title: configDraft.title.trim(),
          grade: configDraft.grade || undefined,
          total_score: configDraft.total_score,
          available_start: configDraft.available_start
            ? dayjs(configDraft.available_start).toISOString()
            : undefined,
          available_end: configDraft.available_end
            ? dayjs(configDraft.available_end).toISOString()
            : undefined,
          agent_id: Number(configDraft.agent_id),
          agent_ids: [Number(configDraft.agent_id)],
          teaching_objectives: configDraft.teaching_objectives || undefined,
          ai_prompt: configDraft.ai_prompt || undefined,
          knowledge_points: JSON.stringify(kps),
          question_config: JSON.stringify({}),
        },
      },
      {
        onSuccess: () => showMessage.success("已保存"),
        onError: (e: Error) => showMessage.error(e.message || "保存失败"),
      },
    );
  };

  const openAddQ = () => {
    setEditingQ(null);
    setQuestionDraft(initialQuestionDraft);
    setQuestionDialogOpen(true);
  };

  const openEditQ = (question: AssessmentQuestion) => {
    const options = parseOptionsRecord(question.options);
    setEditingQ(question);
    setQuestionDraft({
      question_type: question.question_type,
      content: question.content,
      options_A: options.A || "",
      options_B: options.B || "",
      options_C: options.C || "",
      options_D: options.D || "",
      correct_answer: question.correct_answer,
      score: question.score,
      difficulty: question.difficulty,
      knowledge_point: question.knowledge_point || "",
      explanation: question.explanation || "",
    });
    setQuestionDialogOpen(true);
  };

  const validateQuestionDraft = () => {
    if (!questionDraft.content.trim()) {
      showMessage.warning("请输入题目内容");
      return false;
    }
    if (!questionDraft.correct_answer.trim()) {
      showMessage.warning("请输入正确答案");
      return false;
    }
    if (questionDraft.question_type === "choice") {
      const requiredOptions = [
        questionDraft.options_A,
        questionDraft.options_B,
        questionDraft.options_C,
        questionDraft.options_D,
      ];
      if (requiredOptions.some((item) => !item.trim())) {
        showMessage.warning("选择题必须填写 A/B/C/D 四个选项");
        return false;
      }
    }
    if (!Number.isFinite(questionDraft.score) || questionDraft.score < 1) {
      showMessage.warning("分值必须大于 0");
      return false;
    }
    return true;
  };

  const handleSaveQuestion = () => {
    if (!validateQuestionDraft()) return;
    setQSaving(true);
    const options =
      questionDraft.question_type === "choice"
        ? JSON.stringify({
            A: questionDraft.options_A,
            B: questionDraft.options_B,
            C: questionDraft.options_C,
            D: questionDraft.options_D,
          })
        : undefined;
    if (editingQ) {
      updateQuestionMutation.mutate(
        {
          id: editingQ.id,
          data: {
            question_type: questionDraft.question_type,
            content: questionDraft.content.trim(),
            options,
            correct_answer: questionDraft.correct_answer.trim(),
            score: questionDraft.score,
            difficulty: questionDraft.difficulty,
            knowledge_point: questionDraft.knowledge_point.trim() || undefined,
            explanation: questionDraft.explanation.trim() || undefined,
            mode: "fixed",
          },
        },
        {
          onSuccess: () => {
            showMessage.success("已更新");
            setQuestionDialogOpen(false);
          },
          onError: (e: Error) => showMessage.error(e.message || "保存失败"),
          onSettled: () => setQSaving(false),
        },
      );
    } else {
      createQuestionMutation.mutate(
        {
          config_id: configId,
          question_type: questionDraft.question_type,
          content: questionDraft.content.trim(),
          options,
          correct_answer: questionDraft.correct_answer.trim(),
          score: questionDraft.score,
          difficulty: questionDraft.difficulty,
          knowledge_point: questionDraft.knowledge_point.trim() || undefined,
          explanation: questionDraft.explanation.trim() || undefined,
          source: "manual",
          mode: "fixed",
        },
        {
          onSuccess: () => {
            showMessage.success("已添加");
            setQuestionDialogOpen(false);
          },
          onError: (e: Error) => showMessage.error(e.message || "保存失败"),
          onSettled: () => setQSaving(false),
        },
      );
    }
  };

  const handleDeleteQ = (questionId: number) => {
    setConfirmState({ message: "确认删除该题目？删除后无法恢复。", onOk: () => {
      deleteQuestionMutation.mutate(questionId, {
        onSuccess: () => {
          setSelectedIds((prev) => prev.filter((itemId) => itemId !== questionId));
          showMessage.success("已删除");
        },
        onError: (e: Error) => showMessage.error(e.message || "删除失败"),
      });
    }});
  };

  const toggleSelectAll = (checked: boolean) => {
    setSelectedIds(checked ? items.map((item) => item.id) : []);
  };

  const toggleSelectRow = (questionId: number, checked: boolean) => {
    setSelectedIds((prev) => {
      if (checked) {
        return prev.includes(questionId) ? prev : [...prev, questionId];
      }
      return prev.filter((itemId) => itemId !== questionId);
    });
  };

  const handleBatchDelete = () => {
    if (selectedIds.length === 0) return;
    const idsToDelete = [...selectedIds];
    setConfirmState({
      message: `确认批量删除已选的 ${idsToDelete.length} 道固定题？删除后无法恢复。`,
      onOk: async () => {
        try {
          setBatchDeleting(true);
          const results = await Promise.allSettled(
            idsToDelete.map((questionId) => assessmentQuestionApi.delete(questionId)),
          );
          const succeeded = results.filter((r) => r.status === "fulfilled").length;
          const failed = results.length - succeeded;
          setSelectedIds([]);
          await queryClient.invalidateQueries({ queryKey: queryKeys.assessmentQuestions.all });
          if (failed === 0) {
            showMessage.success(`已批量删除 ${succeeded} 道题目`);
          } else {
            showMessage.warning(`已删除 ${succeeded} 道，${failed} 道删除失败`);
          }
        } catch (e: unknown) {
          const message = e instanceof Error ? e.message : "批量删除失败";
          showMessage.error(message || "批量删除失败");
        } finally {
          setBatchDeleting(false);
        }
      },
    });
  };

  const handleGenerate = () => {
    if (!Number.isFinite(genDraft.count) || genDraft.count < 1 || genDraft.count > 50) {
      showMessage.warning("生成数量需在 1 - 50 之间");
      return;
    }
    setGenerating(true);
    setGenDialogOpen(false);
    setGenProgress(0);
    const timer = window.setInterval(() => {
      setGenProgress((prev) => (prev >= 90 ? 90 : prev + Math.random() * 15));
    }, 800);
    const knowledgePoints = genDraft.knowledge_points_text
      .split(/[,，、\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);
    generateQuestionsMutation.mutate(
      {
        configId,
        params: {
          count: genDraft.count,
          question_type: genDraft.question_type || undefined,
          difficulty: genDraft.difficulty || undefined,
          knowledge_points: knowledgePoints.length > 0 ? knowledgePoints : undefined,
        },
      },
      {
        onSuccess: (result) => {
          window.clearInterval(timer);
          setGenProgress(100);
          showMessage.success(result.message || `生成了 ${result.count} 道题`);
          window.setTimeout(() => {
            setGenerating(false);
            setGenProgress(0);
          }, 600);
        },
        onError: (e: Error) => {
          window.clearInterval(timer);
          setGenerating(false);
          setGenProgress(0);
          showMessage.error(e.message || "AI 生成失败");
        },
      },
    );
  };

  const handleAddAdaptive = () => {
    setAdaptiveKPs((prev) => [
      ...prev,
      {
        key: `new_${Date.now()}`,
        knowledge_point: "",
        question_type: "choice",
        score: 10,
        prompt_hint: "",
        mastery_streak: 2,
        max_attempts: 5,
      },
    ]);
  };

  const updateAdaptive = (key: string, field: keyof AdaptiveKP, value: string | number) => {
    setAdaptiveKPs((prev) =>
      prev.map((item) => (item.key === key ? { ...item, [field]: value } : item)),
    );
  };

  const removeAdaptive = (kp: AdaptiveKP) => {
    setConfirmState({ message: "确认删除该知识点？", onOk: async () => {
      if (!kp.key.startsWith("new_")) {
        try {
          await assessmentQuestionApi.delete(Number(kp.key));
        } catch {}
      }
      setAdaptiveKPs((prev) => prev.filter((item) => item.key !== kp.key));
    }});
  };

  const saveAllAdaptive = async () => {
    try {
      setAdaptiveLoading(true);
      for (const kp of adaptiveKPs) {
        if (!kp.knowledge_point.trim()) {
          showMessage.warning("知识点名称不能为空");
          return;
        }
        const adaptiveConfig = JSON.stringify({
          mastery_streak: kp.mastery_streak,
          max_attempts: kp.max_attempts,
          prompt_hint: kp.prompt_hint,
        });
        if (kp.key.startsWith("new_")) {
          await assessmentQuestionApi.create({
            config_id: configId,
            question_type: kp.question_type,
            content: `[自适应] ${kp.knowledge_point}`,
            correct_answer: "AI_GENERATED",
            score: kp.score,
            knowledge_point: kp.knowledge_point,
            source: "manual",
            mode: "adaptive",
            adaptive_config: adaptiveConfig,
          });
        } else {
          await assessmentQuestionApi.update(Number(kp.key), {
            question_type: kp.question_type,
            score: kp.score,
            knowledge_point: kp.knowledge_point,
            mode: "adaptive",
            adaptive_config: adaptiveConfig,
          });
        }
      }
      showMessage.success("已保存");
      void queryClient.invalidateQueries({ queryKey: queryKeys.assessmentQuestions.all });
    } catch (e: any) {
      showMessage.error(e.message || "保存失败");
    } finally {
      setAdaptiveLoading(false);
    }
  };

  const allSelected = items.length > 0 && selectedIds.length === items.length;
  const someSelected = selectedIds.length > 0 && selectedIds.length < items.length;

  const fixedQuestionColumns: ColumnDef<AssessmentQuestion>[] = [
      {
        id: "select",
        header: () => (
          <Checkbox
            checked={allSelected ? true : someSelected ? "indeterminate" : false}
            onCheckedChange={(checked) => toggleSelectAll(Boolean(checked))}
            aria-label="全选当前页固定题"
            disabled={items.length === 0}
          />
        ),
        size: 40,
        meta: {
          headerClassName: "w-10 align-middle",
          cellClassName: "w-10 align-middle",
        },
        cell: ({ row }) => {
          const isChecked = selectedIds.includes(row.original.id);
          return (
            <Checkbox
              checked={isChecked}
              onCheckedChange={(checked) => toggleSelectRow(row.original.id, Boolean(checked))}
              aria-label={`选择题目 ${(page - 1) * pageSize + row.index + 1}`}
            />
          );
        },
      },
      {
        id: "index",
        header: "#",
        size: 48,
        meta: { className: "w-12 align-middle" },
        cell: ({ row }) => (
          <span className="font-mono text-xs tabular-nums text-text-tertiary">
            {(page - 1) * pageSize + row.index + 1}
          </span>
        ),
      },
      {
        id: "question_type",
        header: "题型",
        accessorKey: "question_type",
        size: 104,
        meta: { className: "w-28 align-middle whitespace-nowrap" },
        cell: ({ row }) => (
          <Badge
            variant={TYPE_MAP[row.original.question_type]?.variant || "neutral"}
            className="whitespace-nowrap"
          >
            {TYPE_MAP[row.original.question_type]?.label || row.original.question_type}
          </Badge>
        ),
      },
      {
        id: "content",
        header: "题目内容",
        accessorKey: "content",
        meta: { className: "align-middle" },
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setPreviewQ(row.original)}
            className="block w-full max-w-xl truncate text-left text-sm text-text-base transition-colors hover:text-primary xl:max-w-2xl"
            title={row.original.content}
          >
            {row.original.content}
          </button>
        ),
      },
      {
        id: "score",
        header: "分值",
        accessorKey: "score",
        size: 80,
        meta: {
          headerClassName: "w-20 text-right",
          cellClassName: "w-20 align-middle text-right",
        },
        cell: ({ row }) => (
          <span className="font-mono text-sm font-medium tabular-nums text-text-base">
            {row.original.score}
          </span>
        ),
      },
      {
        id: "difficulty",
        header: "难度",
        accessorKey: "difficulty",
        size: 96,
        meta: { className: "w-24 align-middle whitespace-nowrap" },
        cell: ({ row }) => (
          <Badge
            variant={DIFF_MAP[row.original.difficulty]?.variant || "neutral"}
            className="whitespace-nowrap"
          >
            {DIFF_MAP[row.original.difficulty]?.label || row.original.difficulty}
          </Badge>
        ),
      },
      {
        id: "knowledge_point",
        header: "知识点",
        accessorKey: "knowledge_point",
        size: 144,
        meta: { className: "w-36 align-middle" },
        cell: ({ row }) => (
          <span
            className="block max-w-36 truncate text-sm text-text-secondary"
            title={row.original.knowledge_point || undefined}
          >
            {row.original.knowledge_point || "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "操作",
        size: 120,
        meta: {
          headerClassName: "w-32 text-right",
          cellClassName: "w-32 align-middle text-right",
        },
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
              onClick={() => setPreviewQ(row.original)}
              aria-label={`预览题目 ${(page - 1) * pageSize + row.index + 1}`}
              title="预览题目"
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] p-0 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
              onClick={() => openEditQ(row.original)}
              aria-label={`编辑题目 ${(page - 1) * pageSize + row.index + 1}`}
              title="编辑题目"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] p-0 text-text-tertiary hover:bg-error-soft hover:text-destructive"
              onClick={() => void handleDeleteQ(row.original.id)}
              aria-label={`删除题目 ${(page - 1) * pageSize + row.index + 1}`}
              title="删除题目"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
  ];

  const fixedQuestionTable = useReactTable({
    data: questionsLoading ? [] : items,
    columns: fixedQuestionColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  if (!configIdValid) {
    return (
      <AdminPage>
        <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-3 py-24 text-center">
          <AlertCircle className="h-6 w-6 text-destructive" />
          <div className="text-sm font-medium text-text-base">测评配置编号无效</div>
          <Button variant="outline" size="sm" onClick={() => navigate("/admin/assessment")}>
            <ArrowLeft className="h-3.5 w-3.5" />
            返回测评列表
          </Button>
        </div>
      </AdminPage>
    );
  }

  if (configLoading) {
    return (
      <AdminPage>
        <div className="flex flex-col items-center justify-center gap-2.5 py-24 text-sm text-text-secondary">
          <Loader2 className="h-6 w-6 animate-spin text-text-tertiary" />
          <span>正在加载测评配置…</span>
        </div>
      </AdminPage>
    );
  }

  if (configError) {
    return (
      <AdminPage>
        <div className="mx-auto w-full max-w-2xl py-16">
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--ws-radius-sm)] border border-border-secondary border-l-2 border-l-destructive bg-[var(--ws-color-surface-2)] px-4 py-3 text-sm text-text-secondary"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
              测评配置加载失败，请重试或返回列表
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => navigate("/admin/assessment")}>
                返回列表
              </Button>
              <Button size="sm" onClick={() => void refetchConfig()}>
                <RefreshCw className="h-3.5 w-3.5" />
                重新加载
              </Button>
            </div>
          </div>
        </div>
      </AdminPage>
    );
  }

  return (
    <>
    <AdminPage scrollable>
      <div className="shrink-0 space-y-6 pb-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-[var(--ws-control-height-sm)] px-2 text-text-secondary hover:text-text-base"
              onClick={() => navigate("/admin/assessment")}
            >
              <ArrowLeft className="h-4 w-4" />
              返回列表
            </Button>
            <span className="h-4 w-px bg-border-secondary" aria-hidden="true" />
            <h1 className="m-0 truncate text-lg font-semibold text-text-base">
              {configDraft.title || "测评管理"}
            </h1>
            {configDraft.grade ? (
              <Badge variant="secondary">{configDraft.grade}</Badge>
            ) : null}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate(`/admin/assessment/${configId}/statistics`)}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            答题统计
          </Button>
        </div>

        <div
          className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y border-border-secondary py-2.5 text-sm"
          role="region"
          aria-label="测评配置概览"
        >
          <span className="inline-flex items-center gap-2 text-text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            <span>目标总分</span>
            <strong className="font-mono font-semibold tabular-nums text-primary">
              {configDraft.total_score}
            </strong>
          </span>
          <span className="inline-flex items-center gap-2 text-text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--ws-color-indigo)]" aria-hidden="true" />
            <span>固定题</span>
            <strong className="font-mono font-semibold tabular-nums text-text-base">
              {items.length}
            </strong>
          </span>
          <span className="inline-flex items-center gap-2 text-text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
            <span>自适应知识点</span>
            <strong className="font-mono font-semibold tabular-nums text-text-base">
              {adaptiveKPs.length}
            </strong>
          </span>
          <span className="inline-flex items-center gap-2 text-text-secondary">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                configuredScore > configDraft.total_score
                  ? "bg-warning"
                  : configuredScore === configDraft.total_score && configuredScore > 0
                    ? "bg-success"
                    : "bg-primary",
              )}
              aria-hidden="true"
            />
            <span>已配分值</span>
            <strong
              className={cn(
                "font-mono font-semibold tabular-nums",
                configuredScore > configDraft.total_score
                  ? "text-warning"
                  : configuredScore === configDraft.total_score && configuredScore > 0
                    ? "text-success"
                    : "text-text-base",
              )}
            >
              {configuredScore} / {configDraft.total_score}
            </strong>
          </span>
        </div>
      </div>

      <section className="border-b border-border-secondary pb-6">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="m-0 text-base font-semibold text-text-base">基本设置</h2>
            {isConfigDirty ? (
              <Badge variant="warning">未保存修改</Badge>
            ) : null}
          </div>
          <Button
            type="button"
            size="sm"
            disabled={saveConfigMutation.isPending}
            onClick={() => void handleSaveConfig()}
          >
            {saveConfigMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            保存设置
          </Button>
        </div>

        <div className="space-y-3.5">
        <div className="grid gap-x-4 gap-y-3 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <label htmlFor="cfg-title" className="mb-1.5 block text-xs font-medium text-text-secondary">
              测评标题 <span className="text-destructive" aria-hidden="true">*</span>
            </label>
            <Input
              id="cfg-title"
              maxLength={200}
              placeholder="如：Python循环结构课堂检测"
              value={configDraft.title}
              onChange={(e) => setConfigDraft((prev) => ({ ...prev, title: e.target.value }))}
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="cfg-grade" className="mb-1.5 block text-xs font-medium text-text-secondary">
              年级
            </label>
            <Select
              value={configDraft.grade || FILTER_ALL}
              onValueChange={(value) =>
                setConfigDraft((prev) => ({ ...prev, grade: value === FILTER_ALL ? "" : value }))
              }
            >
              <SelectTrigger id="cfg-grade">
                <SelectValue placeholder="选择年级" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FILTER_ALL}>未设置</SelectItem>
                {GRADE_OPTIONS.map((grade) => (
                  <SelectItem key={grade} value={grade}>
                    {grade}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="lg:col-span-3">
            <label htmlFor="cfg-agent" className="mb-1.5 block text-xs font-medium text-text-secondary">
              智能体 <span className="text-destructive" aria-hidden="true">*</span>
            </label>
            <Select
              value={configDraft.agent_id || FILTER_ALL}
              onValueChange={(value) =>
                setConfigDraft((prev) => ({ ...prev, agent_id: value === FILTER_ALL ? "" : value }))
              }
            >
              <SelectTrigger id="cfg-agent">
                <SelectValue placeholder="选择智能体" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FILTER_ALL}>请选择</SelectItem>
                {agents.map((agent) => (
                  <SelectItem key={agent.id} value={String(agent.id)}>
                    {agent.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="cfg-total-score" className="mb-1.5 block text-xs font-medium text-text-secondary">
              总分
            </label>
            <Input
              id="cfg-total-score"
              type="number"
              min={1}
              max={1000}
              className="font-mono tabular-nums"
              value={configDraft.total_score}
              onChange={(e) =>
                setConfigDraft((prev) => ({
                  ...prev,
                  total_score: asPositiveNumber(e.target.value, prev.total_score),
                }))
              }
            />
          </div>
        </div>

        <div className="grid gap-x-4 gap-y-3 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <label htmlFor="cfg-start" className="mb-1.5 block text-xs font-medium text-text-secondary">
              开放开始时间
            </label>
            <Input
              id="cfg-start"
              type="datetime-local"
              className="font-mono tabular-nums"
              value={configDraft.available_start}
              onChange={(e) =>
                setConfigDraft((prev) => ({ ...prev, available_start: e.target.value }))
              }
            />
          </div>
          <div className="lg:col-span-3">
            <label htmlFor="cfg-end" className="mb-1.5 block text-xs font-medium text-text-secondary">
              开放结束时间
            </label>
            <Input
              id="cfg-end"
              type="datetime-local"
              className="font-mono tabular-nums"
              value={configDraft.available_end}
              onChange={(e) =>
                setConfigDraft((prev) => ({ ...prev, available_end: e.target.value }))
              }
            />
          </div>
          <div className="lg:col-span-6">
            <label htmlFor="cfg-kps" className="mb-1.5 block text-xs font-medium text-text-secondary">
              知识点
            </label>
            <Input
              id="cfg-kps"
              placeholder="如：for循环、while循环、递归"
              value={configDraft.knowledge_points}
              onChange={(e) =>
                setConfigDraft((prev) => ({ ...prev, knowledge_points: e.target.value }))
              }
            />
          </div>
        </div>

        <div className="grid gap-x-4 gap-y-3 md:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <label htmlFor="cfg-objectives" className="mb-1.5 block text-xs font-medium text-text-secondary">
              教学目标
            </label>
            <Input
              id="cfg-objectives"
              placeholder="可选，AI 出题时会参考"
              value={configDraft.teaching_objectives}
              onChange={(e) =>
                setConfigDraft((prev) => ({ ...prev, teaching_objectives: e.target.value }))
              }
            />
          </div>
          <div className="lg:col-span-6">
            <label htmlFor="cfg-ai-prompt" className="mb-1.5 block text-xs font-medium text-text-secondary">
              出题提示
            </label>
            <Input
              id="cfg-ai-prompt"
              placeholder="可选，如：侧重实际应用场景"
              value={configDraft.ai_prompt}
              onChange={(e) => setConfigDraft((prev) => ({ ...prev, ai_prompt: e.target.value }))}
            />
          </div>
        </div>
        </div>
      </section>

      <section className="border-b border-border-secondary pb-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <h2 className="m-0 text-base font-semibold text-text-base">固定题</h2>
            <span className="font-mono text-sm tabular-nums text-text-tertiary">
              {items.length}
            </span>
            {hasFilters ? (
              <span className="text-xs text-text-tertiary">（已筛选）</span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={filterType || FILTER_ALL}
              onValueChange={(value) => {
                setFilterType(value === FILTER_ALL ? undefined : value);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="按题型筛选" className="h-[var(--ws-control-height-sm)] w-28 text-xs">
                <SelectValue placeholder="题型" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FILTER_ALL}>全部题型</SelectItem>
                {Object.entries(TYPE_MAP).map(([value, item]) => (
                  <SelectItem key={value} value={value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={filterDiff || FILTER_ALL}
              onValueChange={(value) => {
                setFilterDiff(value === FILTER_ALL ? undefined : value);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="按难度筛选" className="h-[var(--ws-control-height-sm)] w-28 text-xs">
                <SelectValue placeholder="难度" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={FILTER_ALL}>全部难度</SelectItem>
                {Object.entries(DIFF_MAP).map(([value, item]) => (
                  <SelectItem key={value} value={value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasFilters ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-[var(--ws-control-height-sm)] px-2 text-xs text-text-secondary hover:text-text-base"
                onClick={() => {
                  setFilterType(undefined);
                  setFilterDiff(undefined);
                  setPage(1);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重置筛选
              </Button>
            ) : null}

            <span className="hidden h-4 w-px bg-border-secondary sm:inline-block" aria-hidden="true" />

            <Button type="button" size="sm" variant="outline" onClick={openAddQ}>
              <Plus className="h-3.5 w-3.5" />
              添加题目
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-[color-mix(in_srgb,var(--ws-color-primary)_40%,transparent)] text-primary hover:bg-primary-soft hover:text-primary"
              disabled={generating}
              onClick={() => {
                setGenDraft(initialGenerateDraft);
                setGenDialogOpen(true);
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              AI 生成
            </Button>
          </div>
        </div>

        {selectedIds.length > 0 ? (
          <div
            role="region"
            aria-label="固定题批量操作栏"
            className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--ws-radius-sm)] border border-[color-mix(in_srgb,var(--ws-color-primary)_25%,transparent)] bg-primary-soft px-3.5 py-2 text-sm"
          >
            <span className="text-text-base">
              已选 <strong className="font-mono font-semibold tabular-nums text-primary">{selectedIds.length}</strong> 道固定题
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-[var(--ws-control-height-sm)] px-2.5 text-xs text-text-secondary hover:text-text-base"
                disabled={batchDeleting}
                onClick={() => setSelectedIds([])}
              >
                <X className="h-3.5 w-3.5" />
                取消选择
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-[var(--ws-control-height-sm)] border-[color-mix(in_srgb,var(--ws-color-error)_35%,transparent)] bg-surface px-2.5 text-xs text-destructive hover:bg-error-soft hover:text-destructive"
                disabled={batchDeleting}
                onClick={handleBatchDelete}
              >
                {batchDeleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                批量删除
              </Button>
            </div>
          </div>
        ) : null}

        {generating ? (
          <div className="mb-3 rounded-[var(--ws-radius-sm)] border border-border-secondary bg-primary-soft px-4 py-3">
            <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-primary">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                AI 正在生成题目…
              </span>
              <span className="font-mono tabular-nums">{Math.round(genProgress)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-border-secondary">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${Math.min(100, Math.max(0, genProgress))}%` }}
              />
            </div>
          </div>
        ) : null}

        <div className="border-t border-border-secondary">
          <DataTable
            table={fixedQuestionTable}
            className="border-0"
            tableClassName="min-w-[54rem]"
            emptyState={
              questionsLoading ? (
                <div className="py-12 text-center text-sm text-text-tertiary">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    正在加载题目…
                  </span>
                </div>
              ) : hasFilters ? (
                <div className="flex flex-col items-center gap-2.5 py-12 text-center text-sm text-text-tertiary">
                  <span>当前筛选条件下暂无固定题</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setFilterType(undefined);
                      setFilterDiff(undefined);
                      setPage(1);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    清除筛选
                  </Button>
                </div>
              ) : (
                <div className="py-12 text-center text-sm text-text-tertiary">
                  暂无固定题，可手动添加或 AI 生成
                </div>
              )
            }
          />
        </div>

        {total > 0 ? (
          <div className="flex justify-end border-t border-border-secondary pt-3">
            <DataTablePagination
              currentPage={page}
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
          </div>
        ) : null}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="m-0 text-base font-semibold text-text-base">自适应知识点题</h2>
              <span className="font-mono text-sm tabular-nums text-text-tertiary">{adaptiveKPs.length}</span>
            </div>
            <div className="mt-0.5 text-xs text-text-tertiary">
              答题时 AI 实时出题，答错追加，连续答对即判定掌握
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={handleAddAdaptive}>
              <Plus className="h-3.5 w-3.5" />
              添加知识点
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-[color-mix(in_srgb,var(--ws-color-primary)_40%,transparent)] text-primary hover:bg-primary-soft hover:text-primary"
              disabled={adaptiveLoading}
              onClick={() => void saveAllAdaptive()}
            >
              {adaptiveLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              保存自适应题
            </Button>
          </div>
        </div>

        {adaptiveKPs.length === 0 ? (
          <div className="border-t border-border-secondary py-12 text-center">
            <p className="mb-3 text-sm text-text-tertiary">暂未配置自适应知识点</p>
            <Button type="button" size="sm" variant="outline" onClick={handleAddAdaptive}>
              <Plus className="h-3.5 w-3.5" />
              添加知识点
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-border-secondary">
            <div className="min-w-[56rem]">
              <div className="grid grid-cols-[2rem_minmax(9rem,1fr)_minmax(14rem,2fr)_7.5rem_5.5rem_5.5rem_5.5rem_2.5rem] gap-2 border-b border-border-secondary bg-[var(--ws-color-surface-2)] px-3 py-2.5 text-xs font-semibold text-text-secondary">
                <span>#</span>
                <span>知识点</span>
                <span>考察内容</span>
                <span>题型</span>
                <span>分值</span>
                <span title="连续答对几题判定掌握">掌握</span>
                <span title="最多尝试几次">上限</span>
                <span className="sr-only">操作</span>
              </div>
              <div className="divide-y divide-border-secondary">
              {adaptiveKPs.map((kp, index) => (
                <div
                  key={kp.key}
                  className="grid grid-cols-[2rem_minmax(9rem,1fr)_minmax(14rem,2fr)_7.5rem_5.5rem_5.5rem_5.5rem_2.5rem] items-center gap-2 px-3 py-2.5 transition-colors hover:bg-[var(--ws-color-hover-bg)]"
                >
                <span className="font-mono text-xs font-medium tabular-nums text-text-tertiary">{index + 1}</span>
                <Input
                  className="h-[var(--ws-control-height-sm)] text-sm"
                  aria-label={`自适应知识点 ${index + 1} 名称`}
                  value={kp.knowledge_point}
                  placeholder="如：for循环"
                  onChange={(e) => updateAdaptive(kp.key, "knowledge_point", e.target.value)}
                />
                <Input
                  className="h-[var(--ws-control-height-sm)] text-sm"
                  aria-label={`自适应知识点 ${index + 1} 考察内容`}
                  value={kp.prompt_hint}
                  placeholder="给 AI 的出题提示"
                  onChange={(e) => updateAdaptive(kp.key, "prompt_hint", e.target.value)}
                />
                <Select
                  value={kp.question_type}
                  onValueChange={(value) =>
                    updateAdaptive(kp.key, "question_type", value as "choice" | "fill")
                  }
                >
                  <SelectTrigger
                    aria-label={`自适应知识点 ${index + 1} 题型`}
                    className="h-[var(--ws-control-height-sm)] text-sm"
                  >
                    <SelectValue placeholder="选择题型" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="choice">选择题</SelectItem>
                    <SelectItem value="fill">填空题</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  className="h-[var(--ws-control-height-sm)] font-mono text-sm tabular-nums"
                  aria-label={`自适应知识点 ${index + 1} 分值`}
                  type="number"
                  min={1}
                  max={100}
                  value={kp.score}
                  onChange={(e) =>
                    updateAdaptive(kp.key, "score", asPositiveNumber(e.target.value, kp.score))
                  }
                />
                <Input
                  className="h-[var(--ws-control-height-sm)] font-mono text-sm tabular-nums"
                  aria-label={`自适应知识点 ${index + 1} 掌握题数`}
                  type="number"
                  min={1}
                  max={10}
                  value={kp.mastery_streak}
                  onChange={(e) =>
                    updateAdaptive(
                      kp.key,
                      "mastery_streak",
                      asPositiveNumber(e.target.value, kp.mastery_streak),
                    )
                  }
                />
                <Input
                  className="h-[var(--ws-control-height-sm)] font-mono text-sm tabular-nums"
                  aria-label={`自适应知识点 ${index + 1} 尝试上限`}
                  type="number"
                  min={1}
                  max={20}
                  value={kp.max_attempts}
                  onChange={(e) =>
                    updateAdaptive(
                      kp.key,
                      "max_attempts",
                      asPositiveNumber(e.target.value, kp.max_attempts),
                    )
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] p-0 text-text-tertiary hover:bg-error-soft hover:text-destructive"
                  onClick={() => void removeAdaptive(kp)}
                  aria-label={`删除知识点 ${kp.knowledge_point || index + 1}`}
                  title="删除知识点"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
                </div>
              ))}
              </div>
            </div>
          </div>
        )}
      </section>
      </div>

      <Dialog
        open={questionDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            setQuestionDialogOpen(false);
            setEditingQ(null);
          }
        }}
      >
        <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
          <DialogHeader className="border-b border-border-secondary px-6 py-4 text-left">
            <DialogTitle className="text-base font-semibold text-text-base">
              {editingQ ? "编辑题目" : "添加题目"}
            </DialogTitle>
            <DialogDescription className="text-xs text-text-tertiary">
              配置固定题题干、选项、标准答案与参考解析，保存后立即同步到测评题库
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-text-secondary">题型</span>
              <div className="flex flex-wrap gap-2">
                {(["choice", "fill", "short_answer"] as QuestionType[]).map((value) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    variant={questionDraft.question_type === value ? "default" : "outline"}
                    onClick={() =>
                      setQuestionDraft((prev) => ({ ...prev, question_type: value }))
                    }
                  >
                    {TYPE_MAP[value].label}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="q-content" className="mb-1.5 block text-xs font-medium text-text-secondary">
                题目内容 <span className="text-destructive" aria-hidden="true">*</span>
              </label>
              <Textarea
                id="q-content"
                rows={3}
                placeholder="输入完整题干，支持多行代码片段"
                value={questionDraft.content}
                onChange={(e) =>
                  setQuestionDraft((prev) => ({ ...prev, content: e.target.value }))
                }
              />
            </div>

            {questionDraft.question_type === "choice" ? (
              <div className="rounded-[var(--ws-radius-sm)] border border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-surface-2)_60%,transparent)] p-3.5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-text-secondary">
                    选项设置 <span className="text-destructive" aria-hidden="true">*</span>
                  </span>
                  <span className="text-xs text-text-tertiary">需填写 A / B / C / D 四个选项</span>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  {(["A", "B", "C", "D"] as const).map((key) => {
                    const fieldKey = `options_${key}` as "options_A" | "options_B" | "options_C" | "options_D";
                    return (
                      <div key={key}>
                        <label
                          htmlFor={`q-option-${key}`}
                          className="mb-1 block text-xs font-medium text-text-secondary"
                        >
                          选项 {key}
                        </label>
                        <Input
                          id={`q-option-${key}`}
                          className="bg-surface"
                          placeholder={`输入选项 ${key} 内容`}
                          value={questionDraft[fieldKey]}
                          onChange={(e) =>
                            setQuestionDraft((prev) => ({ ...prev, [fieldKey]: e.target.value }))
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="q-correct-answer" className="text-xs font-medium text-text-secondary">
                  正确答案 <span className="text-destructive" aria-hidden="true">*</span>
                </label>
                {questionDraft.question_type === "choice" ? (
                  <div className="flex items-center gap-1" role="group" aria-label="快捷选择正确答案">
                    {(["A", "B", "C", "D"] as const).map((opt) => {
                      const active = questionDraft.correct_answer.trim().toUpperCase() === opt;
                      return (
                        <Button
                          key={opt}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          className="h-6 min-w-7 px-2 font-mono text-xs"
                          onClick={() =>
                            setQuestionDraft((prev) => ({ ...prev, correct_answer: opt }))
                          }
                        >
                          {opt}
                        </Button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
              <Input
                id="q-correct-answer"
                placeholder={questionDraft.question_type === "choice" ? "如：A" : "输入正确答案"}
                value={questionDraft.correct_answer}
                onChange={(e) =>
                  setQuestionDraft((prev) => ({ ...prev, correct_answer: e.target.value }))
                }
              />
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label htmlFor="q-score" className="mb-1.5 block text-xs font-medium text-text-secondary">
                  分值 <span className="text-destructive" aria-hidden="true">*</span>
                </label>
                <Input
                  id="q-score"
                  type="number"
                  min={1}
                  max={100}
                  className="font-mono tabular-nums"
                  value={questionDraft.score}
                  onChange={(e) =>
                    setQuestionDraft((prev) => ({
                      ...prev,
                      score: asPositiveNumber(e.target.value, prev.score),
                    }))
                  }
                />
              </div>
              <div>
                <label htmlFor="q-difficulty" className="mb-1.5 block text-xs font-medium text-text-secondary">
                  难度
                </label>
                <Select
                  value={questionDraft.difficulty}
                  onValueChange={(value) =>
                    setQuestionDraft((prev) => ({
                      ...prev,
                      difficulty: value as Difficulty,
                    }))
                  }
                >
                  <SelectTrigger id="q-difficulty">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="easy">简单</SelectItem>
                    <SelectItem value="medium">中等</SelectItem>
                    <SelectItem value="hard">困难</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label htmlFor="q-kp" className="mb-1.5 block text-xs font-medium text-text-secondary">
                  知识点
                </label>
                <Input
                  id="q-kp"
                  placeholder="可选，如：for循环"
                  value={questionDraft.knowledge_point}
                  onChange={(e) =>
                    setQuestionDraft((prev) => ({ ...prev, knowledge_point: e.target.value }))
                  }
                />
              </div>
            </div>

            <div>
              <label htmlFor="q-explanation" className="mb-1.5 block text-xs font-medium text-text-secondary">
                参考解析
              </label>
              <Textarea
                id="q-explanation"
                rows={2}
                placeholder="可选，作答完成后向学生展示的解析说明"
                value={questionDraft.explanation}
                onChange={(e) =>
                  setQuestionDraft((prev) => ({ ...prev, explanation: e.target.value }))
                }
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-surface-2)_40%,transparent)] px-6 py-3.5">
            <Button type="button" variant="outline" size="sm" onClick={() => setQuestionDialogOpen(false)}>
              取消
            </Button>
            <Button type="button" size="sm" disabled={qSaving} onClick={() => void handleSaveQuestion()}>
              {qSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {editingQ ? "保存修改" : "添加题目"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(previewQ)}
        onOpenChange={(open) => {
          if (!open) setPreviewQ(null);
        }}
      >
        <DialogContent className="flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
          <DialogHeader className="border-b border-border-secondary px-6 py-4 text-left">
            <DialogTitle className="text-base font-semibold text-text-base">题目预览</DialogTitle>
            {previewQ ? (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <Badge variant={TYPE_MAP[previewQ.question_type]?.variant || "neutral"}>
                  {TYPE_MAP[previewQ.question_type]?.label || previewQ.question_type}
                </Badge>
                <Badge variant={DIFF_MAP[previewQ.difficulty]?.variant || "neutral"}>
                  {DIFF_MAP[previewQ.difficulty]?.label || previewQ.difficulty}
                </Badge>
                <Badge variant="secondary" className="font-mono tabular-nums">
                  {previewQ.score} 分
                </Badge>
                {previewQ.knowledge_point ? (
                  <Badge variant="secondary">{previewQ.knowledge_point}</Badge>
                ) : null}
              </div>
            ) : null}
          </DialogHeader>

          {previewQ ? (
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              <div className="whitespace-pre-wrap text-base leading-relaxed text-text-base">
                {previewQ.content}
              </div>

              {(() => {
                const options = parseOptionsList(previewQ.options);
                if (!options) return null;
                const normalizedAnswer = previewQ.correct_answer.trim().toUpperCase();
                if (Array.isArray(options)) {
                  return (
                    <div className="space-y-2 text-sm">
                      {options.map((item, index) => (
                        <div
                          key={index}
                          className="rounded-[var(--ws-radius-sm)] border border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-surface-2)_40%,transparent)] px-3.5 py-2.5 text-text-base"
                        >
                          {item}
                        </div>
                      ))}
                    </div>
                  );
                }
                return (
                  <div className="space-y-2 text-sm">
                    {Object.entries(options).map(([key, value]) => {
                      const isCorrect = key.trim().toUpperCase() === normalizedAnswer;
                      return (
                        <div
                          key={key}
                          className={cn(
                            "flex items-start gap-2.5 rounded-[var(--ws-radius-sm)] border px-3.5 py-2.5",
                            isCorrect
                              ? "border-[color-mix(in_srgb,var(--ws-color-success)_40%,transparent)] bg-success-soft text-text-base"
                              : "border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-surface-2)_40%,transparent)] text-text-base",
                          )}
                        >
                          <span
                            className={cn(
                              "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold",
                              isCorrect
                                ? "bg-success text-white"
                                : "border border-border-secondary bg-surface text-text-secondary",
                            )}
                          >
                            {key}
                          </span>
                          <span className="flex-1 leading-relaxed">{String(value)}</span>
                          {isCorrect ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="正确选项" />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              <div className="space-y-2 rounded-[var(--ws-radius-sm)] border border-border-secondary border-l-2 border-l-success bg-[color-mix(in_srgb,var(--ws-color-surface-2)_50%,transparent)] px-4 py-3">
                <div className="text-sm font-medium text-success">
                  正确答案：{previewQ.correct_answer}
                </div>
                {previewQ.explanation ? (
                  <div className="text-sm leading-relaxed text-text-secondary">
                    参考解析：{previewQ.explanation}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2 border-t border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-surface-2)_40%,transparent)] px-6 py-3.5">
            {previewQ ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const target = previewQ;
                  setPreviewQ(null);
                  openEditQ(target);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                编辑此题
              </Button>
            ) : null}
            <Button type="button" size="sm" onClick={() => setPreviewQ(null)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={genDialogOpen}
        onOpenChange={(open) => {
          if (!open) setGenDialogOpen(false);
        }}
      >
        <DialogContent className="flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
          <DialogHeader className="border-b border-border-secondary px-6 py-4 text-left">
            <DialogTitle className="flex items-center gap-2 text-base font-semibold text-text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              AI 生成题目
            </DialogTitle>
            <DialogDescription className="text-xs text-text-tertiary">
              结合当前测评的知识点、教学目标与出题提示自动生成固定题
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="gen-count" className="text-xs font-medium text-text-secondary">
                  生成数量 <span className="text-destructive" aria-hidden="true">*</span>
                </label>
                <div className="flex items-center gap-1" role="group" aria-label="快捷数量">
                  {[3, 5, 10, 15].map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      size="sm"
                      variant={genDraft.count === preset ? "default" : "outline"}
                      className="h-6 px-2 font-mono text-xs tabular-nums"
                      onClick={() => setGenDraft((prev) => ({ ...prev, count: preset }))}
                    >
                      {preset} 题
                    </Button>
                  ))}
                </div>
              </div>
              <Input
                id="gen-count"
                type="number"
                min={1}
                max={50}
                className="font-mono tabular-nums"
                value={genDraft.count}
                onChange={(e) =>
                  setGenDraft((prev) => ({
                    ...prev,
                    count: asPositiveNumber(e.target.value, prev.count),
                  }))
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="gen-type" className="mb-1.5 block text-xs font-medium text-text-secondary">
                  题型
                </label>
                <Select
                  value={genDraft.question_type || FILTER_ALL}
                  onValueChange={(value) =>
                    setGenDraft((prev) => ({
                      ...prev,
                      question_type: value === FILTER_ALL ? "" : (value as QuestionType),
                    }))
                  }
                >
                  <SelectTrigger id="gen-type">
                    <SelectValue placeholder="不限（混合出题）" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={FILTER_ALL}>不限（混合）</SelectItem>
                    <SelectItem value="choice">选择题</SelectItem>
                    <SelectItem value="fill">填空题</SelectItem>
                    <SelectItem value="short_answer">简答题</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label htmlFor="gen-diff" className="mb-1.5 block text-xs font-medium text-text-secondary">
                  难度
                </label>
                <Select
                  value={genDraft.difficulty || FILTER_ALL}
                  onValueChange={(value) =>
                    setGenDraft((prev) => ({
                      ...prev,
                      difficulty: value === FILTER_ALL ? "" : (value as Difficulty),
                    }))
                  }
                >
                  <SelectTrigger id="gen-diff">
                    <SelectValue placeholder="不限（自动分布）" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={FILTER_ALL}>不限（自动分布）</SelectItem>
                    <SelectItem value="easy">简单</SelectItem>
                    <SelectItem value="medium">中等</SelectItem>
                    <SelectItem value="hard">困难</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <label htmlFor="gen-kps" className="mb-1.5 block text-xs font-medium text-text-secondary">
                知识点范围
              </label>
              <Textarea
                id="gen-kps"
                rows={3}
                placeholder="可填多个，用逗号/顿号/空格分隔，留空表示沿用基本设置中的知识点"
                value={genDraft.knowledge_points_text}
                onChange={(e) =>
                  setGenDraft((prev) => ({
                    ...prev,
                    knowledge_points_text: e.target.value,
                  }))
                }
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border-secondary bg-[color-mix(in_srgb,var(--ws-color-surface-2)_40%,transparent)] px-6 py-3.5">
            <Button type="button" variant="outline" size="sm" onClick={() => setGenDialogOpen(false)}>
              取消
            </Button>
            <Button type="button" size="sm" disabled={generating} onClick={() => void handleGenerate()}>
              {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              开始生成
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminPage>

    <ConfirmDialog
      open={confirmState !== null}
      onOpenChange={(open) => { if (!open) setConfirmState(null); }}
      title="确认操作"
      description={confirmState?.message ?? ""}
      confirmText="确认"
      variant="destructive"
      onConfirm={() => { confirmState?.onOk(); setConfirmState(null); }}
    />
    </>
  );
};

export default QuestionsPage;
