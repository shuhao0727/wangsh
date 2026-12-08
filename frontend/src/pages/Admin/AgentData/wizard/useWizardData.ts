/**
 * 新建任务分析向导 — 数据加载、模板增删、近期活跃时段与实时数据量预估
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import { agentDataApi, aiAgentsApi, type AIAgent } from "@services/agents";
import { showMessage } from "@/lib/toast";
import type {
  AgentOption,
  PromptTemplate,
  RecentActivity,
  VolumePreviewState,
} from "./types";

interface UseWizardDataParams {
  agentId: string;
  analysisAgentId: string;
  startDate: string;
  endDate: string;
  dateRangeInvalid: boolean;
  className: string;
  onDefaultAgentId: (value: string) => void;
  onDefaultAnalysisAgentId: (value: string) => void;
  onTemplatesReset?: () => void;
}

export function useWizardData({
  agentId,
  analysisAgentId,
  startDate,
  endDate,
  dateRangeInvalid,
  className,
  onDefaultAgentId,
  onDefaultAnalysisAgentId,
  onTemplatesReset,
}: UseWizardDataParams) {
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

  const agentOptions = useMemo<AgentOption[]>(
    () =>
      agents.map((a) => ({
        label: a.agent_name || a.name || `智能体${a.id}`,
        value: String(a.id),
      })),
    [agents],
  );

  // 默认选中第一个智能体
  useEffect(() => {
    if (agentId || agentOptions.length === 0) return;
    onDefaultAgentId(agentOptions[0].value);
  }, [agentOptions, agentId, onDefaultAgentId]);

  useEffect(() => {
    if (analysisAgentId || agentOptions.length === 0) return;
    onDefaultAnalysisAgentId(agentOptions[0].value);
  }, [agentOptions, analysisAgentId, onDefaultAnalysisAgentId]);

  // 提示词模板状态
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>([]);
  const [promptTemplateId, setPromptTemplateId] = useState("");
  const [customPrompt, setCustomPrompt] = useState("");
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState("");
  const [templatesReloadTick, setTemplatesReloadTick] = useState(0);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deletingTemplate, setDeletingTemplate] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setTemplatesLoading(true);
    setTemplatesError("");
    setPromptTemplateId("");
    setCustomPrompt("");
    onTemplatesReset?.();
    void agentDataApi
      .listAnalysisPromptTemplates("hot_questions")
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
  }, [templatesReloadTick, onTemplatesReset]);

  const saveTemplate = useCallback(
    async (name: string): Promise<boolean> => {
      if (!customPrompt.trim()) {
        showMessage.warning("请先填写提示词内容");
        return false;
      }
      const trimmedName = name.trim();
      if (!trimmedName) {
        showMessage.warning("请输入模板名称");
        return false;
      }
      setSavingTemplate(true);
      try {
        const res = await agentDataApi.createAnalysisPromptTemplate({
          analysis_type: "hot_questions",
          name: trimmedName,
          content: customPrompt.trim(),
          is_active: true,
          is_default: false,
          sort_order: 100,
        });
        if (!res.success) {
          showMessage.error(res.message || "保存模板失败");
          return false;
        }
        showMessage.success("模板已保存");
        const createdId = (res.data as { id?: number } | null)?.id;
        const next = await agentDataApi.listAnalysisPromptTemplates("hot_questions");
        if (next.success) {
          const items = (next.data as PromptTemplate[]) || [];
          setPromptTemplates(items);
          if (createdId) {
            setPromptTemplateId(String(createdId));
          }
        }
        return true;
      } catch (err: unknown) {
        showMessage.error(err instanceof Error ? err.message : "保存模板失败");
        return false;
      } finally {
        setSavingTemplate(false);
      }
    },
    [customPrompt],
  );

  const deleteTemplate = useCallback(async (): Promise<boolean> => {
    if (!promptTemplateId) return false;
    setDeletingTemplate(true);
    try {
      const res = await agentDataApi.deleteAnalysisPromptTemplate(Number(promptTemplateId));
      if (!res.success) {
        showMessage.error(res.message || "删除模板失败");
        return false;
      }
      showMessage.success("模板已删除");
      const next = await agentDataApi.listAnalysisPromptTemplates("hot_questions");
      if (next.success) {
        const items = (next.data as PromptTemplate[]) || [];
        setPromptTemplates(items);
        const fb = items.find((i) => i.is_default) || items[0];
        setPromptTemplateId(fb ? String(fb.id) : "");
        setCustomPrompt(fb?.content || "");
      }
      return true;
    } catch (err: unknown) {
      showMessage.error(err instanceof Error ? err.message : "删除模板失败");
      return false;
    } finally {
      setDeletingTemplate(false);
    }
  }, [promptTemplateId]);

  // 查询所选智能体的近期活跃时段（近 30 天）
  const [recentActivity, setRecentActivity] = useState<RecentActivity>(null);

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

      const req = agentDataApi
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
  }, [agentId, startDate, endDate, dateRangeInvalid, className, volumeRefreshTick]);

  const reloadAgents = useCallback(() => setAgentsReloadTick((v) => v + 1), []);
  const reloadTemplates = useCallback(() => setTemplatesReloadTick((v) => v + 1), []);
  const refreshVolume = useCallback(() => setVolumeRefreshTick((v) => v + 1), []);

  return {
    agentOptions,
    agentsLoading,
    agentsError,
    reloadAgents,
    promptTemplates,
    promptTemplateId,
    setPromptTemplateId,
    customPrompt,
    setCustomPrompt,
    templatesLoading,
    templatesError,
    templatesReloadTick,
    reloadTemplates,
    savingTemplate,
    deletingTemplate,
    saveTemplate,
    deleteTemplate,
    recentActivity,
    volumePreview,
    refreshVolume,
  };
}
