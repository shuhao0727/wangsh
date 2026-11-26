/**
 * 新建任务分析 — 四步向导（C1 · 玉露清岚）
 * Step 1: 选择数据源 | Step 2: 教学设计 | Step 3: LLM 配置 | Step 4: 确认分析
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Database,
  Flame,
  GitBranch,
  Info,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import dayjs from "dayjs";
import { agentDataApi } from "@services/znt/api";
import aiAgentsApi from "@services/znt/api/ai-agents-api";
import { showMessage } from "@/lib/toast";
import type { AIAgent } from "@services/znt/types";
import { navigateBackFromTaskAnalysis } from "./results/SharedResultLayout";

type AnalysisType = "hot" | "chains";

type PromptTemplate = {
  id: number;
  analysis_type: "hot_questions" | "student_chains";
  name: string;
  content: string;
  is_default?: boolean;
};

type TeacherMark = {
  time: string;
  question: string;
};

type VolumePreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | {
      status: "ready";
      questionCount: number;
      bucketCount: number;
      sessionCount?: number;
      hasMoreSessions?: boolean;
    }
  | { status: "error"; message: string };

const STEP_ITEMS = [
  { step: 1, label: "数据源" },
  { step: 2, label: "教学设计" },
  { step: 3, label: "LLM 配置" },
  { step: 4, label: "确认分析" },
] as const;

const BUCKET_OPTIONS = [
  { value: 60, label: "1 分钟" },
  { value: 180, label: "3 分钟" },
  { value: 300, label: "5 分钟" },
] as const;

const GOAL_OPTIONS = [
  { key: "uncover_new", label: "发现未覆盖的新问题方向" },
  { key: "track_deviation", label: "追踪偏离教师主线的趋势" },
  { key: "suggest_task_sheet", label: "生成可加入任务单的教学建议" },
  { key: "compare_previous", label: "与历史分析对比" },
] as const;

const TASK_SHEET_OUTLINE_PRESETS = [
  {
    key: "inquiry",
    label: "探究任务单框架",
    content: "一、学习目标\n1. \n\n二、课堂核心任务\n1. \n2. \n\n三、拓展思考\n1. ",
  },
  {
    key: "layered",
    label: "分层实践框架",
    content: "一、基础必做任务\n1. \n\n二、进阶提升任务\n1. \n\n三、常见疑问与反思\n1. ",
  },
] as const;

const FIELD_LABEL_CLASS = "block text-sm font-medium text-text-base";
const FIELD_HINT_CLASS = "mt-1.5 text-xs leading-relaxed text-text-tertiary";
const CONTROL_SURFACE_CLASS =
  "h-9 border-[var(--ws-color-border)] bg-surface text-sm text-text-base";
const FOCUS_RING_CLASS =
  "focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-[var(--ws-color-primary-light)] focus-visible:ring-offset-0";

const TaskAnalysisNewPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const analysisType: AnalysisType = searchParams.get("type") === "chains" ? "chains" : "hot";
  const isChain = analysisType === "chains";
  const backendAnalysisType = isChain ? "student_chains" : "hot_questions";
  const analysisAgentLabel = isChain ? "光束图认知路径智能体" : "热点问题诊断智能体";
  const analysisAgentHelp = isChain
    ? "调用 API 生成学生轨迹、教师提问效果和分层干预方案"
    : "调用 API 生成主题根因、任务单盲区和可执行教学建议";

  // 智能体列表状态
  const [agents, setAgents] = useState<AIAgent[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsError, setAgentsError] = useState("");
  const [agentsReloadTick, setAgentsReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setAgentsLoading(true);
    setAgentsError("");
    void aiAgentsApi
      .getAgents()
      .then((res) => {
        if (cancelled) return;
        if (res && res.success === false) {
          setAgentsError(res.message || "获取智能体列表失败");
          return;
        }
        const items = res?.data?.items ?? [];
        setAgents(items);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "获取智能体列表失败";
        setAgentsError(msg);
      })
      .finally(() => {
        if (!cancelled) setAgentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [agentsReloadTick]);

  const agentOptions = useMemo(
    () =>
      agents.map((a) => ({
        label: a.agent_name || a.name || `智能体${a.id}`,
        value: String(a.id),
      })),
    [agents],
  );

  // 向导步骤与表单字段
  const [step, setStep] = useState(1);
  const [taskSheet, setTaskSheet] = useState("");
  const [agentId, setAgentId] = useState("");
  const [analysisAgentId, setAnalysisAgentId] = useState("");
  const [mergeThreshold, setMergeThreshold] = useState(0.3);
  const [startDate, setStartDate] = useState(() =>
    dayjs().subtract(7, "day").format("YYYY-MM-DD"),
  );
  const [endDate, setEndDate] = useState(() => dayjs().format("YYYY-MM-DD"));
  const [className, setClassName] = useState("");
  const [bucketSeconds, setBucketSeconds] = useState(180);

  // 提示词模板状态
  const [customPrompt, setCustomPrompt] = useState("");
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>([]);
  const [promptTemplateId, setPromptTemplateId] = useState("");
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState("");
  const [templatesReloadTick, setTemplatesReloadTick] = useState(0);
  const [showPromptEditor, setShowPromptEditor] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [confirmDeleteTemplate, setConfirmDeleteTemplate] = useState(false);
  const [deletingTemplate, setDeletingTemplate] = useState(false);

  // 教师提问标记 & 分析目标
  const [teacherMarks, setTeacherMarks] = useState<TeacherMark[]>([]);
  const [goalFlags, setGoalFlags] = useState<Record<string, boolean>>({
    uncover_new: true,
    track_deviation: true,
    suggest_task_sheet: true,
    compare_previous: false,
  });

  // 提交与流式进度状态
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [progress, setProgress] = useState(0);
  const [progressSteps, setProgressSteps] = useState<string[]>([]);
  const [partialResults, setPartialResults] = useState<string[]>([]);
  const streamAbortRef = useRef<AbortController | null>(null);
  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  // 加载提示词模板（随模式切换重置）
  useEffect(() => {
    let cancelled = false;
    setTemplatesLoading(true);
    setTemplatesError("");
    setPromptTemplateId("");
    setCustomPrompt("");
    setSaveTemplateOpen(false);
    setConfirmDeleteTemplate(false);
    setSubmitError("");
    void agentDataApi
      .listAnalysisPromptTemplates(backendAnalysisType)
      .then((res) => {
        if (cancelled) return;
        if (!res.success) {
          setTemplatesError(res.message || "加载提示词模板失败");
          setPromptTemplates([]);
          return;
        }
        const items = (res.data as PromptTemplate[]) || [];
        setPromptTemplates(items);
        const def = items.find((i) => i.is_default) || items[0];
        if (def) {
          setPromptTemplateId(String(def.id));
          setCustomPrompt(def.content);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setTemplatesError(err instanceof Error ? err.message : "加载提示词模板失败");
      })
      .finally(() => {
        if (!cancelled) setTemplatesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [backendAnalysisType, templatesReloadTick]);

  // 默认选中第一个智能体
  useEffect(() => {
    if (agentId || agentOptions.length === 0) return;
    setAgentId(agentOptions[0].value);
  }, [agentOptions, agentId]);

  useEffect(() => {
    if (analysisAgentId || agentOptions.length === 0) return;
    setAnalysisAgentId(agentOptions[0].value);
  }, [agentOptions, analysisAgentId]);

  // 查询所选智能体的近期活跃时段（近 30 天）
  const [recentActivity, setRecentActivity] = useState<{
    firstAt?: string;
    lastAt?: string;
  } | null>(null);

  useEffect(() => {
    if (!agentId) {
      setRecentActivity(null);
      return;
    }
    let cancelled = false;
    const endAt = dayjs().endOf("day").toISOString();
    const startAt = dayjs().subtract(30, "day").startOf("day").toISOString();
    void agentDataApi
      .analyzeHotQuestions({
        agent_id: Number(agentId),
        start_at: startAt,
        end_at: endAt,
        bucket_seconds: 900,
        top_n: 1,
      })
      .then((res) => {
        if (cancelled) return;
        if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
          const buckets = res.data;
          setRecentActivity({
            firstAt: buckets[0]?.bucket_start,
            lastAt: buckets[buckets.length - 1]?.bucket_start,
          });
        } else {
          setRecentActivity(null);
        }
      })
      .catch(() => {
        if (!cancelled) setRecentActivity(null);
      });
    return () => {
      cancelled = true;
    };
  }, [agentId]);

  // 校验日期区间
  const dateRangeInvalid = Boolean(
    startDate && endDate && dayjs(startDate).isAfter(dayjs(endDate)),
  );

  // 实时数据量预览（所选智能体 + 日期范围 + 班级）
  const [volumePreview, setVolumePreview] = useState<VolumePreviewState>({ status: "idle" });
  const [volumeRefreshTick, setVolumeRefreshTick] = useState(0);

  useEffect(() => {
    if (!agentId || !startDate || !endDate || dateRangeInvalid) {
      setVolumePreview({ status: "idle" });
      return;
    }
    let cancelled = false;
    setVolumePreview({ status: "loading" });

    const timer = window.setTimeout(() => {
      const startIso = dayjs(startDate).startOf("day").toISOString();
      const endIso = dayjs(endDate).endOf("day").toISOString();
      const trimmedClass = className.trim() || undefined;

      const req = isChain
        ? agentDataApi
            .analyzeStudentChains({
              agent_id: Number(agentId),
              start_at: startIso,
              end_at: endIso,
              class_name: trimmedClass,
              limit_sessions: 20,
            })
            .then((res) => {
              if (cancelled) return;
              if (!res.success) {
                setVolumePreview({
                  status: "error",
                  message: res.message || "无法获取实时数据量",
                });
                return;
              }
              const sessions = Array.isArray(res.data) ? res.data : [];
              const questionCount = sessions.reduce((sum, item) => {
                const msgQuestions = Array.isArray(item.messages)
                  ? item.messages.filter((m) => m.message_type === "question").length
                  : 0;
                return sum + (msgQuestions || item.turns || 0);
              }, 0);
              setVolumePreview({
                status: "ready",
                questionCount,
                bucketCount: sessions.length,
                sessionCount: sessions.length,
                hasMoreSessions: sessions.length >= 20,
              });
            })
        : agentDataApi
            .analyzeHotQuestions({
              agent_id: Number(agentId),
              start_at: startIso,
              end_at: endIso,
              bucket_seconds: 900,
              top_n: 1,
              class_name: trimmedClass,
            })
            .then((res) => {
              if (cancelled) return;
              if (!res.success) {
                setVolumePreview({
                  status: "error",
                  message: res.message || "无法获取实时数据量",
                });
                return;
              }
              const buckets = Array.isArray(res.data) ? res.data : [];
              const questionCount = buckets.reduce(
                (sum, b) => sum + (typeof b.question_count === "number" ? b.question_count : 0),
                0,
              );
              setVolumePreview({
                status: "ready",
                questionCount,
                bucketCount: buckets.length,
              });
            });

      void req.catch((err: unknown) => {
        if (cancelled) return;
        setVolumePreview({
          status: "error",
          message: err instanceof Error ? err.message : "实时预估请求失败",
        });
      });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [agentId, startDate, endDate, dateRangeInvalid, className, isChain, volumeRefreshTick]);

  // 教师提问标记增删改
  const addTeacherMark = () => setTeacherMarks((prev) => [...prev, { time: "", question: "" }]);
  const removeTeacherMark = (idx: number) =>
    setTeacherMarks((prev) => prev.filter((_, i) => i !== idx));
  const updateTeacherMark = (idx: number, field: "time" | "question", value: string) =>
    setTeacherMarks((prev) =>
      prev.map((mark, i) => (i === idx ? { ...mark, [field]: value } : mark)),
    );

  // 套用近期活跃日期
  const applyRecentActivityRange = () => {
    if (!recentActivity) return;
    if (recentActivity.firstAt) setStartDate(dayjs(recentActivity.firstAt).format("YYYY-MM-DD"));
    if (recentActivity.lastAt) setEndDate(dayjs(recentActivity.lastAt).format("YYYY-MM-DD"));
  };

  // 套用空白任务单结构框架
  const applyTaskSheetPreset = (content: string) => {
    setTaskSheet((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${content}` : content));
  };

  // 保存 / 删除提示词模板
  const handleConfirmSaveTemplate = async () => {
    if (!customPrompt.trim()) {
      showMessage.warning("请先填写提示词内容");
      return;
    }
    const trimmedName = newTemplateName.trim();
    if (!trimmedName) {
      showMessage.warning("请输入模板名称");
      return;
    }
    setSavingTemplate(true);
    try {
      const res = await agentDataApi.createAnalysisPromptTemplate({
        analysis_type: backendAnalysisType,
        name: trimmedName,
        content: customPrompt.trim(),
        is_active: true,
        is_default: false,
        sort_order: 100,
      });
      if (!res.success) {
        showMessage.error(res.message || "保存模板失败");
        return;
      }
      showMessage.success("模板已保存");
      setSaveTemplateOpen(false);
      setNewTemplateName("");
      const createdId = (res.data as { id?: number } | null)?.id;
      const next = await agentDataApi.listAnalysisPromptTemplates(backendAnalysisType);
      if (next.success) {
        const items = (next.data as PromptTemplate[]) || [];
        setPromptTemplates(items);
        if (createdId) {
          setPromptTemplateId(String(createdId));
        }
      }
    } catch (err: unknown) {
      showMessage.error(err instanceof Error ? err.message : "保存模板失败");
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleConfirmDeleteTemplate = async () => {
    if (!promptTemplateId) return;
    setDeletingTemplate(true);
    try {
      const res = await agentDataApi.deleteAnalysisPromptTemplate(Number(promptTemplateId));
      if (!res.success) {
        showMessage.error(res.message || "删除模板失败");
        return;
      }
      showMessage.success("模板已删除");
      setConfirmDeleteTemplate(false);
      const next = await agentDataApi.listAnalysisPromptTemplates(backendAnalysisType);
      if (next.success) {
        const items = (next.data as PromptTemplate[]) || [];
        setPromptTemplates(items);
        const fb = items.find((i) => i.is_default) || items[0];
        setPromptTemplateId(fb ? String(fb.id) : "");
        setCustomPrompt(fb?.content || "");
      }
    } catch (err: unknown) {
      showMessage.error(err instanceof Error ? err.message : "删除模板失败");
    } finally {
      setDeletingTemplate(false);
    }
  };

  // 步骤校验与切换
  const validateStep = useCallback(
    (s: number): boolean => {
      if (s === 1) {
        if (!agentId) {
          showMessage.warning("请选择数据来源智能体");
          return false;
        }
        if (!startDate || !endDate) {
          showMessage.warning("请选择完整的起止日期");
          return false;
        }
        if (dateRangeInvalid) {
          showMessage.warning("开始日期不能晚于结束日期");
          return false;
        }
      }
      if (s === 2 && !isChain && !taskSheet.trim()) {
        showMessage.warning("请输入任务单内容");
        return false;
      }
      if (s === 3 && !analysisAgentId) {
        showMessage.warning(`请选择${analysisAgentLabel}`);
        return false;
      }
      return true;
    },
    [agentId, startDate, endDate, dateRangeInvalid, isChain, taskSheet, analysisAgentId, analysisAgentLabel],
  );

  const goNext = () => {
    if (validateStep(step)) {
      setSubmitError("");
      setStep((s) => Math.min(s + 1, 4));
    }
  };

  const goPrev = () => {
    setSubmitError("");
    setStep((s) => Math.max(s - 1, 1));
  };

  // 提交并消费 SSE 分析流
  const handleSave = async () => {
    if (!validateStep(1) || !validateStep(2) || !validateStep(3)) return;
    streamAbortRef.current?.abort();
    const controller = new AbortController();
    streamAbortRef.current = controller;

    setSubmitError("");
    setSaving(true);
    setProgress(0);
    setProgressSteps(["正在建立分析连接..."]);
    setPartialResults([]);

    try {
      const basePayload = {
        title: (
          taskSheet.trim().split("\n")[0] || (isChain ? "学生问题链分析" : "热点问题分析")
        ).slice(0, 60),
        task_sheet: taskSheet.trim() || undefined,
        agent_id: Number(agentId),
        analysis_agent_id: analysisAgentId ? Number(analysisAgentId) : undefined,
        start_at: dayjs(startDate).startOf("day").toISOString(),
        end_at: dayjs(endDate).endOf("day").toISOString(),
        class_name: className.trim() || undefined,
        custom_prompt: customPrompt.trim() || undefined,
        prompt_template_id: promptTemplateId ? Number(promptTemplateId) : undefined,
        teacher_marks: teacherMarks
          .filter((m) => m.time)
          .map((m) => ({
            time: dayjs(`${startDate} ${m.time}`).toISOString(),
            question: m.question,
          })),
        merge_threshold: mergeThreshold,
      };

      const onEvent = (event: string, payload: Record<string, unknown>) => {
        if (typeof payload.progress === "number") {
          setProgress(Math.max(0, Math.min(100, Math.round(payload.progress))));
        }
        if (typeof payload.message === "string" && payload.message.trim()) {
          setProgressSteps((prev) => [...prev, payload.message as string]);
        }
        if (event === "partial_result" && payload.result && typeof payload.result === "object") {
          const v = payload.result as Record<string, unknown>;
          if (v.theme_count !== undefined) {
            setPartialResults((prev) => [...prev, `已生成 ${String(v.theme_count)} 个热点主题`]);
          } else if (v.chain_count !== undefined) {
            setPartialResults((prev) => [...prev, `已生成 ${String(v.chain_count)} 条学生问题链`]);
          } else if (typeof v.executive_summary === "string" && v.executive_summary) {
            setPartialResults((prev) => [...prev, `摘要：${v.executive_summary}`]);
          } else if (v.analysis_agent_status === "skipped") {
            setPartialResults((prev) => [...prev, "深度分析未完成，已保存基础结果"]);
          }
        }
      };

      const res = await (isChain
        ? agentDataApi.saveStudentChainAnalysisStream(basePayload, { onEvent }, controller.signal)
        : agentDataApi.saveHotQuestionAnalysisStream(
            { ...basePayload, task_sheet: taskSheet.trim(), bucket_seconds: bucketSeconds },
            { onEvent },
            controller.signal,
          ));

      if (controller.signal.aborted) {
        setSaving(false);
        return;
      }

      if (!res.success) {
        const msg = res.message || "分析失败，请检查配置后重试";
        setSubmitError(msg);
        showMessage.error(msg);
        setSaving(false);
        return;
      }

      const data = (res.data ?? {}) as { id?: number; view?: string };
      const id = data.id;
      const view = data.view || (isChain ? "beam" : "timeline");
      setProgress(100);
      setProgressSteps((prev) => [...prev, "分析完成，正在跳转结果报告..."]);
      redirectTimerRef.current = window.setTimeout(() => {
        window.location.href = `/task-analysis/${id}?view=${view}&type=${analysisType}`;
      }, 600);
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        setSaving(false);
        return;
      }
      const msg = err instanceof Error ? err.message : "分析请求异常，请稍后重试";
      setSubmitError(msg);
      showMessage.error(msg);
      setSaving(false);
      setProgress(0);
      setProgressSteps([]);
      setPartialResults([]);
    }
  };

  const handleCancelStream = () => {
    streamAbortRef.current?.abort();
    if (redirectTimerRef.current !== null) {
      window.clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    setSaving(false);
    setProgress(0);
    setProgressSteps([]);
    setPartialResults([]);
    showMessage.info("已取消本次分析");
  };

  // 派生展示字段
  const selectedAgentName = agentOptions.find((o) => o.value === agentId)?.label || "未选择";
  const selectedAnalysisAgentName =
    agentOptions.find((o) => o.value === analysisAgentId)?.label || "未选择";
  const selectedTemplate = promptTemplates.find((t) => String(t.id) === promptTemplateId);
  const selectedTemplateName = selectedTemplate
    ? `${selectedTemplate.name}${selectedTemplate.is_default ? "（默认）" : ""}`
    : customPrompt.trim()
      ? "自定义提示词"
      : "系统默认";
  const validTeacherMarksCount = teacherMarks.filter((m) => m.time.trim()).length;
  const selectedGoals = GOAL_OPTIONS.filter((g) => goalFlags[g.key]);
  const taskSheetLines = taskSheet.trim() ? taskSheet.trim().split("\n").length : 0;

  // 实时数据量提示条（复用在步骤 1 底部与步骤 4 顶部）
  const renderVolumeBanner = (compact = false) => {
    if (!agentId || dateRangeInvalid) return null;

    if (volumePreview.status === "loading") {
      return (
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center gap-2.5 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] ${
            compact ? "px-3.5 py-2.5" : "px-4 py-3"
          } text-xs text-text-secondary`}
        >
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
          <span>正在核对所选时段内的实时对话数据量...</span>
        </div>
      );
    }

    if (volumePreview.status === "error") {
      return (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] ${
            compact ? "px-3.5 py-2.5" : "px-4 py-3"
          } text-xs text-text-secondary`}
        >
          <div className="flex items-center gap-2">
            <Info className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
            <span>实时数据量预估暂不可用（{volumePreview.message}），仍可直接提交分析。</span>
          </div>
          <button
            type="button"
            onClick={() => setVolumeRefreshTick((v) => v + 1)}
            className={`inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            重试
          </button>
        </div>
      );
    }

    if (volumePreview.status !== "ready") return null;

    const isEmpty = isChain
      ? (volumePreview.sessionCount ?? 0) === 0
      : volumePreview.questionCount === 0;

    if (isEmpty) {
      return (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-warning-soft ${
            compact ? "px-3.5 py-2.5" : "px-4 py-3"
          } text-xs text-warning`}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="leading-relaxed">
              当前所选时段暂未检测到匹配的{isChain ? "学生会话" : "学生提问"}记录，建议调整起止日期
              {recentActivity?.firstAt ? "或使用近期活跃时段" : ""}。
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {recentActivity?.firstAt && (
              <button
                type="button"
                onClick={applyRecentActivityRange}
                className={`rounded-sm font-medium text-warning underline underline-offset-2 ${FOCUS_RING_CLASS}`}
              >
                填入近期活跃时段
              </button>
            )}
            {!compact && (
              <button
                type="button"
                onClick={() => setStep(1)}
                className={`rounded-sm font-medium text-warning underline underline-offset-2 ${FOCUS_RING_CLASS}`}
              >
                返回调整时段
              </button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-primary-soft ${
          compact ? "px-3.5 py-2.5" : "px-4 py-3"
        } text-xs text-text-base`}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Database className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="font-medium text-primary">实时数据量</span>
          <span className="text-text-secondary">
            {isChain ? (
              <>
                已检测到{" "}
                <strong className="font-mono font-semibold tabular-nums text-text-base">
                  {volumePreview.hasMoreSessions ? "20+" : volumePreview.sessionCount}
                </strong>{" "}
                个学生会话（抽样含{" "}
                <strong className="font-mono font-semibold tabular-nums text-text-base">
                  {volumePreview.questionCount}
                </strong>{" "}
                轮提问）
              </>
            ) : (
              <>
                所选时段共命中{" "}
                <strong className="font-mono font-semibold tabular-nums text-text-base">
                  {volumePreview.questionCount}
                </strong>{" "}
                条学生提问，分布于{" "}
                <strong className="font-mono font-semibold tabular-nums text-text-base">
                  {volumePreview.bucketCount}
                </strong>{" "}
                个活跃时段
                {className.trim() ? "（班级筛选将在提交后生效）" : ""}
              </>
            )}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setVolumeRefreshTick((v) => v + 1)}
          aria-label="刷新实时数据量"
          className={`inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          刷新
        </button>
      </div>
    );
  };

  return (
    <div className="ws-task-analysis-shell flex h-screen flex-col">
      {/* 56px 顶栏（与 SharedResultLayout 严格对齐） */}
      <header className="ws-task-analysis-header sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--ws-color-border-secondary)] bg-surface px-5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 gap-1.5 px-2.5 text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
            onClick={navigateBackFromTaskAnalysis}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            返回
          </Button>
          <div className="h-4 w-px shrink-0 bg-[var(--ws-color-border)]" aria-hidden="true" />
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-[length:var(--ws-text-md)] font-semibold leading-tight tracking-tight text-text-base">
              {isChain ? "新建学生问题链分析" : "新建热点问题分析"}
            </h1>
            <Badge
              variant={isChain ? "violet" : "primary"}
              className="shrink-0 gap-1 font-medium"
            >
              {isChain ? (
                <GitBranch className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Flame className="h-3 w-3" aria-hidden="true" />
              )}
              {isChain ? "问题链" : "热点"}
            </Badge>
          </div>
        </div>

        <span
          aria-live="polite"
          className="inline-flex shrink-0 items-center rounded-full border border-[var(--ws-color-border-secondary)] bg-primary-soft px-3 py-1 font-mono text-xs font-medium tabular-nums text-primary"
        >
          {saving ? `执行中 ${progress}%` : `步骤 ${step} / ${STEP_ITEMS.length}`}
        </span>
      </header>

      {saving ? (
        /* 提交中 · SSE 流式分析进度面板 */
        <main className="flex flex-1 items-center justify-center overflow-y-auto px-5 py-8 sm:px-6">
          <section
            aria-label="分析执行进度"
            className="w-full max-w-2xl overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-surface"
          >
            <div className="border-b border-[var(--ws-color-border-secondary)] px-6 py-6">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-text-base">
                      {isChain ? "正在分析学生问题链" : "正在分析课程热点问题"}
                    </h2>
                    <p className="mt-0.5 text-xs text-text-tertiary">
                      数据源：{selectedAgentName} · 分析引擎：{selectedAnalysisAgentName}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-lg font-semibold tabular-nums text-primary">
                  {progress}%
                </span>
              </div>

              <div
                role="progressbar"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="任务分析进度"
                className="mt-5 h-2 overflow-hidden rounded-full bg-[var(--ws-color-surface-2)]"
              >
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <div className="space-y-4 px-6 py-5">
              <div>
                <div className="mb-2 text-xs font-medium text-text-tertiary">执行日志</div>
                <div
                  role="log"
                  aria-live="polite"
                  className="max-h-48 space-y-1.5 overflow-y-auto rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-3.5 py-3"
                >
                  {progressSteps.map((s, idx) => {
                    const isLatest = idx === progressSteps.length - 1;
                    return (
                      <div
                        key={`step-log-${idx}`}
                        className={`flex items-start gap-2 text-sm ${
                          isLatest ? "font-medium text-text-base" : "text-text-secondary"
                        }`}
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                        <span>{s}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {partialResults.length > 0 && (
                <div>
                  <div className="mb-2 text-xs font-medium text-text-tertiary">阶段产出</div>
                  <ul className="divide-y divide-[var(--ws-color-border-secondary)] rounded-sm border border-[var(--ws-color-border-secondary)] bg-surface">
                    {partialResults.map((r, idx) => (
                      <li key={`partial-${idx}`} className="px-3.5 py-2.5 text-sm text-text-secondary">
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-6 py-3.5">
              <span className="text-xs text-text-tertiary">
                完成后将自动跳转至分析结果报告页
              </span>
              <Button
                type="button"
                variant="outline"
                className="h-9 px-3.5"
                onClick={handleCancelStream}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                取消分析
              </Button>
            </footer>
          </section>
        </main>
      ) : (
        /* 一体化 C1 向导主面板（顶部 4 步进度轨 | 主表单内容区 | 底部对齐操作栏） */
        <main className="flex-1 overflow-y-auto">
          <div className="ws-task-analysis-content max-w-4xl">
            <div className="overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-surface">
              {/* 1. 顶部 4 步进度轨 */}
              <nav
                aria-label="创建步骤"
                className="border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-5 py-4 sm:px-7"
              >
                <ol className="flex items-center">
                  {STEP_ITEMS.map(({ step: s, label }, idx) => {
                    const done = s < step;
                    const active = s === step;
                    return (
                      <React.Fragment key={label}>
                        {idx > 0 && (
                          <li
                            aria-hidden="true"
                            className={`mx-2 h-px flex-1 transition-colors sm:mx-3 ${
                              s <= step ? "bg-primary" : "bg-[var(--ws-color-border)]"
                            }`}
                          />
                        )}
                        <li className="shrink-0">
                          <button
                            type="button"
                            disabled={!done && !active}
                            onClick={() => {
                              if (done) {
                                setSubmitError("");
                                setStep(s);
                              }
                            }}
                            aria-current={active ? "step" : undefined}
                            className={`group inline-flex items-center gap-2 rounded-sm border px-2.5 py-1.5 text-sm transition-colors ${FOCUS_RING_CLASS} ${
                              active
                                ? "border-[var(--ws-color-border)] bg-surface font-semibold text-primary"
                                : done
                                  ? "cursor-pointer border-transparent bg-transparent font-medium text-text-base hover:bg-[var(--ws-color-hover-bg)] hover:text-primary"
                                  : "cursor-default border-transparent bg-transparent font-normal text-text-tertiary"
                            }`}
                          >
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums transition-colors ${
                                active
                                  ? "bg-primary text-primary-foreground"
                                  : done
                                    ? "bg-primary-soft text-primary"
                                    : "border border-[var(--ws-color-border)] bg-surface text-text-tertiary"
                              }`}
                            >
                              {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : s}
                            </span>
                            <span className="whitespace-nowrap">{label}</span>
                          </button>
                        </li>
                      </React.Fragment>
                    );
                  })}
                </ol>
              </nav>

              {/* 初始化加载失败提示条 */}
              {agentsError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] bg-error-soft px-5 py-3 text-sm text-destructive sm:px-7"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>智能体列表加载失败：{agentsError}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 border-[var(--ws-color-border)] bg-surface text-text-base"
                    onClick={() => setAgentsReloadTick((v) => v + 1)}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    重新加载
                  </Button>
                </div>
              )}

              {/* 2. 主表单内容区 */}
              <div className="px-5 py-6 sm:px-7 sm:py-7">
                {/* Step 1: 选择数据源 */}
                {step === 1 && (
                  <section aria-labelledby="wizard-step-1-title" className="space-y-6">
                    <div className="border-b border-[var(--ws-color-border-secondary)] pb-4">
                      <h2
                        id="wizard-step-1-title"
                        className="text-lg font-semibold text-text-base"
                      >
                        选择数据源
                      </h2>
                      <p className="mt-1 text-sm text-text-secondary">
                        {isChain
                          ? "确定学生问题链的目标智能体、班级范围与课堂起止日期。"
                          : "确定热点诊断的目标智能体、班级范围、日期区间与时间桶统计粒度。"}
                      </p>
                    </div>

                    <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                      <div>
                        <label htmlFor="wizard-source-agent" className={FIELD_LABEL_CLASS}>
                          数据来源智能体
                          <span className="ml-1 text-destructive" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <Select
                          value={agentId || "__empty__"}
                          onValueChange={(v) => setAgentId(v === "__empty__" ? "" : v)}
                          disabled={agentsLoading && agentOptions.length === 0}
                        >
                          <SelectTrigger
                            id="wizard-source-agent"
                            aria-label="数据来源智能体"
                            className={`mt-1.5 ${CONTROL_SURFACE_CLASS}`}
                          >
                            <SelectValue
                              placeholder={
                                agentsLoading ? "正在加载智能体列表..." : "请选择智能体"
                              }
                            />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__empty__">请选择</SelectItem>
                            {agentOptions.map((o) => (
                              <SelectItem key={o.value} value={o.value}>
                                {o.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        {agentsLoading && agentOptions.length === 0 ? (
                          <p className={FIELD_HINT_CLASS}>正在获取可用智能体列表...</p>
                        ) : !agentsLoading && !agentsError && agentOptions.length === 0 ? (
                          <p className="mt-1.5 text-xs text-warning">
                            暂无可用智能体，请先在「智能体管理」中创建并启用。
                          </p>
                        ) : agentId && recentActivity?.firstAt ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-tertiary">
                            <span className="font-mono tabular-nums">
                              近期活跃：{dayjs(recentActivity.firstAt).format("YYYY-MM-DD")} ~{" "}
                              {dayjs(recentActivity.lastAt).format("YYYY-MM-DD")}
                            </span>
                            <button
                              type="button"
                              className={`rounded-sm font-medium text-primary underline-offset-2 hover:underline ${FOCUS_RING_CLASS}`}
                              onClick={applyRecentActivityRange}
                            >
                              填入该时段
                            </button>
                          </div>
                        ) : (
                          <p className={FIELD_HINT_CLASS}>
                            选择承载课堂学生提问记录的对话智能体。
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="wizard-class-name" className={FIELD_LABEL_CLASS}>
                          班级
                          <span className="ml-1 text-xs font-normal text-text-tertiary">
                            （可选）
                          </span>
                        </label>
                        <Input
                          id="wizard-class-name"
                          aria-label="班级"
                          placeholder="全部班级，例如：高一(3)班"
                          value={className}
                          onChange={(e) => setClassName(e.target.value)}
                          className={`mt-1.5 ${CONTROL_SURFACE_CLASS}`}
                        />
                        <p className={FIELD_HINT_CLASS}>
                          留空表示统计所选智能体的全部班级对话记录。
                        </p>
                      </div>

                      <div>
                        <label htmlFor="wizard-start-date" className={FIELD_LABEL_CLASS}>
                          开始日期
                        </label>
                        <Input
                          id="wizard-start-date"
                          aria-label="开始日期"
                          type="date"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          className={`mt-1.5 ${CONTROL_SURFACE_CLASS} font-mono tabular-nums`}
                        />
                      </div>

                      <div>
                        <label htmlFor="wizard-end-date" className={FIELD_LABEL_CLASS}>
                          结束日期
                        </label>
                        <Input
                          id="wizard-end-date"
                          aria-label="结束日期"
                          type="date"
                          value={endDate}
                          onChange={(e) => setEndDate(e.target.value)}
                          className={`mt-1.5 ${CONTROL_SURFACE_CLASS} font-mono tabular-nums`}
                        />
                      </div>

                      {dateRangeInvalid && (
                        <div
                          role="alert"
                          className="flex items-center gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-error-soft px-3.5 py-2.5 text-xs text-destructive sm:col-span-2"
                        >
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>开始日期不能晚于结束日期，请调整查询时间区间。</span>
                        </div>
                      )}
                    </div>

                    <div className="border-t border-[var(--ws-color-border-secondary)] pt-5">
                      {isChain ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
                          <span className="font-medium text-text-base">时间对齐方式</span>
                          <span className="text-text-tertiary">
                            问题链模式按学生会话与真实时间戳自动汇聚轨迹，无需切分时间桶。
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <span id="wizard-bucket-label" className={FIELD_LABEL_CLASS}>
                              时间桶粒度
                            </span>
                            <p className="mt-0.5 text-xs text-text-tertiary">
                              按固定时间窗聚合课堂提问波峰，推荐 3 分钟。
                            </p>
                          </div>
                          <div
                            role="radiogroup"
                            aria-labelledby="wizard-bucket-label"
                            className="inline-flex w-fit overflow-hidden rounded-sm border border-[var(--ws-color-border)] bg-surface"
                          >
                            {BUCKET_OPTIONS.map((opt, idx) => {
                              const selected = bucketSeconds === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  onClick={() => setBucketSeconds(opt.value)}
                                  className={`inline-flex h-9 items-center justify-center px-4 font-mono text-sm font-medium tabular-nums transition-colors ${FOCUS_RING_CLASS} ${
                                    idx > 0
                                      ? "border-l border-[var(--ws-color-border-secondary)]"
                                      : ""
                                  } ${
                                    selected
                                      ? "bg-primary text-primary-foreground"
                                      : "bg-surface text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {renderVolumeBanner(true)}
                  </section>
                )}

                {/* Step 2: 教学设计 */}
                {step === 2 && (
                  <section aria-labelledby="wizard-step-2-title" className="space-y-6">
                    <div className="border-b border-[var(--ws-color-border-secondary)] pb-4">
                      <h2
                        id="wizard-step-2-title"
                        className="text-lg font-semibold text-text-base"
                      >
                        教学设计与课堂锚点
                      </h2>
                      <p className="mt-1 text-sm text-text-secondary">
                        {isChain
                          ? "补充课程任务单（可选）与教师提问时间节点，辅助标注学生认知路径的起点与分叉。"
                          : "提供本课任务单（必填）与教师关键提问节点，帮助精准区分回应型与生成性问题。"}
                      </p>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label htmlFor="wizard-task-sheet" className={FIELD_LABEL_CLASS}>
                          {isChain ? "课程任务单" : "任务单内容"}
                          {isChain ? (
                            <span className="ml-1 text-xs font-normal text-text-tertiary">
                              （可选）
                            </span>
                          ) : (
                            <span className="ml-1 text-destructive" aria-hidden="true">
                              *
                            </span>
                          )}
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          {TASK_SHEET_OUTLINE_PRESETS.map((preset) => (
                            <button
                              key={preset.key}
                              type="button"
                              onClick={() => applyTaskSheetPreset(preset.content)}
                              className={`rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:border-[var(--ws-color-border)] hover:text-primary ${FOCUS_RING_CLASS}`}
                            >
                              + {preset.label}
                            </button>
                          ))}
                          {taskSheet.trim().length > 0 && (
                            <button
                              type="button"
                              onClick={() => setTaskSheet("")}
                              className={`rounded-sm px-2 py-1 text-xs text-text-tertiary transition-colors hover:bg-error-soft hover:text-destructive ${FOCUS_RING_CLASS}`}
                            >
                              清空
                            </button>
                          )}
                        </div>
                      </div>

                      <Textarea
                        id="wizard-task-sheet"
                        aria-label={isChain ? "课程任务单" : "任务单内容"}
                        className={`mt-2 min-h-48 resize-y border-[var(--ws-color-border)] bg-surface px-4 py-3 text-base leading-relaxed text-text-base ${FOCUS_RING_CLASS}`}
                        placeholder={
                          isChain
                            ? "粘贴课堂任务单、教学目标或教师主问题..."
                            : "粘贴任务单中的核心问题与探究要求...\n\n例如：\n1. 编写一个 for 循环打印 1 到 10\n2. 用 if 判断奇偶数"
                        }
                        value={taskSheet}
                        onChange={(e) => setTaskSheet(e.target.value)}
                      />
                      <div className="mt-1.5 flex items-center justify-between text-xs text-text-tertiary">
                        <span>第一行将自动作为本次分析的默认标题。</span>
                        <span className="font-mono tabular-nums">
                          {taskSheet.length} 字 · {taskSheetLines} 行
                        </span>
                      </div>
                    </div>

                    <div className="border-t border-[var(--ws-color-border-secondary)] pt-6">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className={FIELD_LABEL_CLASS}>教师提问标记</span>
                            <span className="rounded-full bg-[var(--ws-color-surface-2)] px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-text-secondary">
                              {teacherMarks.length} 条
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-text-tertiary">
                            标记课堂中教师提出主问题的时刻；不填写时系统将自动识别教师提问锚点。
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={addTeacherMark}
                          className="h-9 px-3.5 text-sm"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          添加提问节点
                        </Button>
                      </div>

                      {teacherMarks.length === 0 ? (
                        <div className="rounded-sm border border-dashed border-[var(--ws-color-border)] bg-[var(--ws-color-workspace-muted)] px-4 py-5 text-center text-xs text-text-tertiary">
                          暂未添加教师提问标记。系统将根据对话时序自动识别教师主问题。
                        </div>
                      ) : (
                        <div className="divide-y divide-[var(--ws-color-border-secondary)] overflow-hidden rounded-sm border border-[var(--ws-color-border-secondary)] bg-surface">
                          {teacherMarks.map((mark, idx) => (
                            <div
                              key={`teacher-mark-${idx}`}
                              className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center"
                            >
                              <span className="w-6 shrink-0 text-center font-mono text-xs font-semibold tabular-nums text-text-tertiary">
                                {idx + 1}
                              </span>
                              <Input
                                type="time"
                                aria-label={`第 ${idx + 1} 条提问时间`}
                                value={mark.time}
                                onChange={(e) => updateTeacherMark(idx, "time", e.target.value)}
                                className={`${CONTROL_SURFACE_CLASS} w-full shrink-0 font-mono tabular-nums sm:w-32`}
                              />
                              <Input
                                aria-label={`第 ${idx + 1} 条提问内容`}
                                value={mark.question}
                                onChange={(e) => updateTeacherMark(idx, "question", e.target.value)}
                                className={`${CONTROL_SURFACE_CLASS} min-w-0 flex-1`}
                                placeholder="输入教师课堂提问内容或引导语"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => removeTeacherMark(idx)}
                                aria-label={`移除第 ${idx + 1} 条提问标记`}
                                className="h-9 w-9 shrink-0 text-text-tertiary hover:bg-error-soft hover:text-destructive"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                      {teacherMarks.some((m) => !m.time.trim() && m.question.trim()) && (
                        <p className="mt-2 text-xs text-warning">
                          提示：未填写时刻的提问节点不会计入课堂时间轴，请补充对应时刻。
                        </p>
                      )}
                    </div>
                  </section>
                )}

                {/* Step 3: LLM 配置 */}
                {step === 3 && (
                  <section aria-labelledby="wizard-step-3-title" className="space-y-6">
                    <div className="border-b border-[var(--ws-color-border-secondary)] pb-4">
                      <h2
                        id="wizard-step-3-title"
                        className="text-lg font-semibold text-text-base"
                      >
                        配置 LLM 分析
                      </h2>
                      <p className="mt-1 text-sm text-text-secondary">
                        选择深度诊断智能体、关注维度、归并阈值与分析提示词模板。
                      </p>
                    </div>

                    <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                      <div>
                        <label htmlFor="wizard-analysis-agent" className={FIELD_LABEL_CLASS}>
                          {analysisAgentLabel}
                          <span className="ml-1 text-destructive" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <Select
                          value={analysisAgentId || "__empty__"}
                          onValueChange={(v) => setAnalysisAgentId(v === "__empty__" ? "" : v)}
                          disabled={agentsLoading && agentOptions.length === 0}
                        >
                          <SelectTrigger
                            id="wizard-analysis-agent"
                            aria-label={analysisAgentLabel}
                            className={`mt-1.5 ${CONTROL_SURFACE_CLASS}`}
                          >
                            <SelectValue placeholder="选择已配置 API Key 的智能体" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__empty__">请选择</SelectItem>
                            {agentOptions.map((o) => (
                              <SelectItem key={o.value} value={o.value}>
                                {o.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className={FIELD_HINT_CLASS}>{analysisAgentHelp}</p>
                      </div>

                      <div>
                        <label htmlFor="wizard-prompt-template" className={FIELD_LABEL_CLASS}>
                          提示词模板
                        </label>
                        <Select
                          value={promptTemplateId || "__custom__"}
                          disabled={templatesLoading}
                          onValueChange={(v) => {
                            setConfirmDeleteTemplate(false);
                            if (v === "__custom__") {
                              setPromptTemplateId("");
                              return;
                            }
                            setPromptTemplateId(v);
                            const matched = promptTemplates.find((i) => String(i.id) === v);
                            if (matched) setCustomPrompt(matched.content);
                          }}
                        >
                          <SelectTrigger
                            id="wizard-prompt-template"
                            aria-label="提示词模板"
                            className={`mt-1.5 ${CONTROL_SURFACE_CLASS}`}
                          >
                            <SelectValue
                              placeholder={templatesLoading ? "加载模板中..." : "选择模板"}
                            />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__custom__">自定义</SelectItem>
                            {promptTemplates.map((t) => (
                              <SelectItem key={t.id} value={String(t.id)}>
                                {t.name}
                                {t.is_default ? "（默认）" : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {templatesError ? (
                          <div className="mt-1.5 flex items-center gap-2 text-xs text-destructive">
                            <span>{templatesError}</span>
                            <button
                              type="button"
                              onClick={() => setTemplatesReloadTick((v) => v + 1)}
                              className={`rounded-sm font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
                            >
                              重试
                            </button>
                          </div>
                        ) : (
                          <p className={FIELD_HINT_CLASS}>
                            支持复用预设模板，或在下方展开编辑器微调后另存为新模板。
                          </p>
                        )}
                      </div>
                    </div>

                    {/* 分析目标 */}
                    <div className="border-t border-[var(--ws-color-border-secondary)] pt-6">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className={FIELD_LABEL_CLASS}>分析目标</span>
                        <span className="font-mono text-xs tabular-nums text-text-tertiary">
                          已选 {selectedGoals.length} / {GOAL_OPTIONS.length}
                        </span>
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {GOAL_OPTIONS.map(({ key, label }) => {
                          const checked = Boolean(goalFlags[key]);
                          return (
                            <label
                              key={key}
                              className={`flex cursor-pointer items-center gap-2.5 rounded-sm border px-3.5 py-2.5 text-sm transition-colors ${
                                checked
                                  ? "border-[var(--ws-color-border)] bg-primary-soft text-text-base"
                                  : "border-[var(--ws-color-border-secondary)] bg-surface text-text-secondary hover:border-[var(--ws-color-border)] hover:bg-[var(--ws-color-hover-bg)]"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setGoalFlags((prev) => ({ ...prev, [key]: e.target.checked }))
                                }
                                className={`h-4 w-4 shrink-0 rounded border-[var(--ws-color-border-strong)] accent-primary ${FOCUS_RING_CLASS}`}
                              />
                              <span>{label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* 合并灵敏度 */}
                    <div className="border-t border-[var(--ws-color-border-secondary)] pt-6">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <label htmlFor="wizard-merge-threshold" className={FIELD_LABEL_CLASS}>
                            合并灵敏度
                          </label>
                          <p className="mt-0.5 text-xs text-text-tertiary">
                            数值越低越容易合并相似提问（宽松），越高越保留细分差异（严格）。
                          </p>
                        </div>
                        <span className="rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-text-base">
                          {mergeThreshold.toFixed(2)}
                        </span>
                      </div>
                      <div className="mt-3 flex items-center gap-3">
                        <span className="shrink-0 font-mono text-xs tabular-nums text-text-tertiary">
                          宽松 0.20
                        </span>
                        <input
                          id="wizard-merge-threshold"
                          aria-label="合并灵敏度"
                          type="range"
                          min={0.2}
                          max={0.5}
                          step={0.05}
                          value={mergeThreshold}
                          onChange={(e) => setMergeThreshold(Number(e.target.value))}
                          className={`h-2 flex-1 cursor-pointer appearance-none rounded-full bg-[var(--ws-color-surface-2)] accent-primary ${FOCUS_RING_CLASS}`}
                        />
                        <span className="shrink-0 font-mono text-xs tabular-nums text-text-tertiary">
                          严格 0.50
                        </span>
                      </div>
                    </div>

                    {/* 自定义提示词展开区 */}
                    <div className="border-t border-[var(--ws-color-border-secondary)] pt-5">
                      <button
                        type="button"
                        aria-expanded={showPromptEditor}
                        onClick={() => setShowPromptEditor((prev) => !prev)}
                        className={`flex w-full items-center justify-between gap-2 rounded-sm py-1 text-left transition-colors hover:text-primary ${FOCUS_RING_CLASS}`}
                      >
                        <div className="flex items-center gap-2">
                          <ChevronDown
                            className={`h-4 w-4 text-text-tertiary transition-transform ${
                              showPromptEditor ? "rotate-180" : ""
                            }`}
                            aria-hidden="true"
                          />
                          <span className="text-sm font-medium text-text-base">
                            {showPromptEditor ? "收起自定义提示词" : "展开自定义提示词"}
                          </span>
                        </div>
                        <span className="font-mono text-xs tabular-nums text-text-tertiary">
                          {customPrompt.trim().length} 字
                        </span>
                      </button>

                      {showPromptEditor && (
                        <div className="mt-3 space-y-3">
                          <Textarea
                            aria-label="自定义分析提示词"
                            className={`min-h-36 resize-y border-[var(--ws-color-border)] bg-surface px-3.5 py-2.5 font-mono text-xs leading-relaxed text-text-base ${FOCUS_RING_CLASS}`}
                            placeholder="自定义 AI 分析提示词，留空则采用系统默认指令..."
                            value={customPrompt}
                            onChange={(e) => setCustomPrompt(e.target.value)}
                          />

                          {saveTemplateOpen ? (
                            <div className="flex flex-wrap items-center gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] p-2.5">
                              <Input
                                aria-label="新模板名称"
                                value={newTemplateName}
                                onChange={(e) => setNewTemplateName(e.target.value)}
                                placeholder={
                                  isChain ? "学生问题链自定义模板" : "热点问题自定义模板"
                                }
                                className={`${CONTROL_SURFACE_CLASS} min-w-48 flex-1`}
                              />
                              <Button
                                type="button"
                                className="h-9 px-3.5"
                                disabled={savingTemplate}
                                onClick={handleConfirmSaveTemplate}
                              >
                                {savingTemplate ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                确认保存
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                className="h-9 px-3"
                                onClick={() => {
                                  setSaveTemplateOpen(false);
                                  setNewTemplateName("");
                                }}
                              >
                                取消
                              </Button>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="h-9 px-3.5 text-sm"
                                onClick={() => {
                                  setConfirmDeleteTemplate(false);
                                  setNewTemplateName(
                                    isChain ? "学生问题链自定义模板" : "热点问题自定义模板",
                                  );
                                  setSaveTemplateOpen(true);
                                }}
                              >
                                保存为模板
                              </Button>

                              {promptTemplateId &&
                                (confirmDeleteTemplate ? (
                                  <div className="inline-flex items-center gap-2 rounded-sm border border-[var(--ws-color-border-secondary)] bg-error-soft px-3 py-1">
                                    <span className="text-xs text-destructive">
                                      确认删除「{selectedTemplate?.name}」？
                                    </span>
                                    <Button
                                      type="button"
                                      variant="destructive"
                                      size="sm"
                                      className="px-2.5 text-xs"
                                      disabled={deletingTemplate}
                                      onClick={handleConfirmDeleteTemplate}
                                    >
                                      {deletingTemplate ? "删除中..." : "确认删除"}
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="px-2 text-xs"
                                      onClick={() => setConfirmDeleteTemplate(false)}
                                    >
                                      取消
                                    </Button>
                                  </div>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    className="h-9 px-3 text-sm text-destructive hover:bg-error-soft hover:text-destructive"
                                    onClick={() => setConfirmDeleteTemplate(true)}
                                  >
                                    删除当前模板
                                  </Button>
                                ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* Step 4: 确认分析 */}
                {step === 4 && (
                  <section aria-labelledby="wizard-step-4-title" className="space-y-6">
                    <div className="border-b border-[var(--ws-color-border-secondary)] pb-4">
                      <h2
                        id="wizard-step-4-title"
                        className="text-lg font-semibold text-text-base"
                      >
                        确认分析配置
                      </h2>
                      <p className="mt-1 text-sm text-text-secondary">
                        核对数据源、教学设计与 LLM 参数后即可启动流式分析，点击「修改」可快速返回对应步骤。
                      </p>
                    </div>

                    {/* 实时数据量提示 */}
                    {renderVolumeBanner(false)}

                    {/* 提交失败错态提示 */}
                    {submitError && (
                      <div
                        role="alert"
                        className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--ws-color-border-secondary)] bg-error-soft px-4 py-3 text-sm text-destructive"
                      >
                        <div className="flex items-start gap-2">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>上次分析启动失败：{submitError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSubmitError("")}
                          aria-label="关闭错误提示"
                          className={`rounded-sm p-1 text-destructive hover:bg-surface ${FOCUS_RING_CLASS}`}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {/* 结构化摘要分组（轻发丝线分隔，无双层套娃卡片） */}
                    <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                      {/* 分组 1：数据源 */}
                      <div className="pb-5">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-text-base">1. 数据源范围</h3>
                          <button
                            type="button"
                            onClick={() => setStep(1)}
                            className={`rounded-sm px-1.5 py-0.5 text-xs font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
                          >
                            修改
                          </button>
                        </div>
                        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-text-tertiary">分析类型</dt>
                            <dd className="font-medium text-text-base">
                              {isChain ? "学生问题链分析" : "热点问题分析"}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-text-tertiary">数据源智能体</dt>
                            <dd className="truncate font-medium text-text-base">
                              {selectedAgentName}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-text-tertiary">日期范围</dt>
                            <dd className="font-mono font-medium tabular-nums text-text-base">
                              {startDate} ~ {endDate}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-text-tertiary">班级范围</dt>
                            <dd className="truncate font-medium text-text-base">
                              {className.trim() || "全部班级"}
                            </dd>
                          </div>
                          {!isChain && (
                            <div className="flex items-baseline justify-between gap-3">
                              <dt className="shrink-0 text-text-tertiary">时间桶粒度</dt>
                              <dd className="font-mono font-medium tabular-nums text-text-base">
                                {bucketSeconds / 60} 分钟
                              </dd>
                            </div>
                          )}
                        </dl>
                      </div>

                      {/* 分组 2：教学设计 */}
                      <div className="py-5">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-text-base">2. 教学设计</h3>
                          <button
                            type="button"
                            onClick={() => setStep(2)}
                            className={`rounded-sm px-1.5 py-0.5 text-xs font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
                          >
                            修改
                          </button>
                        </div>
                        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-text-tertiary">任务单</dt>
                            <dd className="font-mono font-medium tabular-nums text-text-base">
                              {taskSheet.trim()
                                ? `已填写（${taskSheet.trim().length} 字）`
                                : "未填写"}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-text-tertiary">教师提问标记</dt>
                            <dd className="font-mono font-medium tabular-nums text-text-base">
                              {validTeacherMarksCount > 0
                                ? `${validTeacherMarksCount} 个节点`
                                : "自动识别"}
                            </dd>
                          </div>
                        </dl>
                        {taskSheet.trim() && (
                          <p className="mt-3 line-clamp-2 rounded-sm bg-[var(--ws-color-workspace-muted)] px-3 py-2 text-xs leading-relaxed text-text-secondary">
                            {taskSheet.trim()}
                          </p>
                        )}
                      </div>

                      {/* 分组 3：LLM 配置 */}
                      <div className="pt-5">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-text-base">3. LLM 分析配置</h3>
                          <button
                            type="button"
                            onClick={() => setStep(3)}
                            className={`rounded-sm px-1.5 py-0.5 text-xs font-medium text-primary hover:underline ${FOCUS_RING_CLASS}`}
                          >
                            修改
                          </button>
                        </div>
                        <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-text-tertiary">分析智能体</dt>
                            <dd className="truncate font-medium text-text-base">
                              {selectedAnalysisAgentName}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-text-tertiary">提示词模板</dt>
                            <dd className="truncate font-medium text-text-base">
                              {selectedTemplateName}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-text-tertiary">合并灵敏度</dt>
                            <dd className="font-mono font-medium tabular-nums text-text-base">
                              {mergeThreshold.toFixed(2)}
                            </dd>
                          </div>
                          <div className="flex items-baseline justify-between gap-3">
                            <dt className="shrink-0 text-text-tertiary">分析目标</dt>
                            <dd className="truncate font-mono font-medium tabular-nums text-text-base">
                              {selectedGoals.length > 0
                                ? `${selectedGoals.length} 项关注维度`
                                : "未单独勾选"}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    </div>
                  </section>
                )}
              </div>

              {/* 3. 底部对齐操作栏（一体化面板内，无游离按钮） */}
              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-workspace-muted)] px-5 py-4 sm:px-7">
                {step > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 px-4"
                    onClick={goPrev}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    上一步
                  </Button>
                ) : (
                  <span className="text-xs text-text-tertiary">
                    带 <span className="text-destructive">*</span> 为必填项，可在提交前随时返回修改
                  </span>
                )}

                {step < 4 ? (
                  <Button type="button" className="h-9 px-5" onClick={goNext}>
                    下一步
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    className="h-9 px-6"
                    disabled={saving || !agentId || !analysisAgentId || (!isChain && !taskSheet.trim())}
                    onClick={handleSave}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    {isChain ? "开始问题链分析" : "开始热点分析"}
                  </Button>
                )}
              </footer>
            </div>
          </div>
        </main>
      )}
    </div>
  );
};

export default TaskAnalysisNewPage;
