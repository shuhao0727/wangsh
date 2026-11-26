/**
 * 测评编辑页 - /admin/assessment/editor/new 或 /admin/assessment/editor/:id
 * 新建时：填写基本信息后创建，跳转到 QuestionsPage 管理题目
 * 编辑时：直接跳转到 QuestionsPage
 */
import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { AlertCircle, Loader2, RefreshCw, Save } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import { assessmentConfigApi } from "@services/assessment";
import { aiAgentsApi } from "@services/agents";
import type { AIAgent } from "@services/znt/types";
import { logger } from "@services/logger";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";

const GRADE_OPTIONS = [
  "高一", "高二", "高三",
  "初一", "初二", "初三",
  "七年级", "八年级", "九年级",
] as const;

const TITLE_MAX_LENGTH = 200;

export const parseKnowledgePoints = (raw?: string): string[] => {
  const text = String(raw || "").trim();
  if (!text) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const token of text.split(/[,，、\s]+/)) {
    const item = token.trim();
    if (item && !seen.has(item)) {
      seen.add(item);
      result.push(item);
    }
  }
  return result;
};

const formSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "请输入标题")
    .max(TITLE_MAX_LENGTH, `标题不能超过${TITLE_MAX_LENGTH}个字符`),
  grade: z.string().optional(),
  agent_id: z.string().min(1, "请选择智能体"),
  knowledge_points: z.string().optional(),
  teaching_objectives: z.string().optional(),
});

type FormValues = z.infer<typeof formSchema>;

const EditorPage: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isNew = id === undefined || id === "new";
  const [saving, setSaving] = useState(false);
  const [agents, setAgents] = useState<AIAgent[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [agentsError, setAgentsError] = useState<string | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      grade: "",
      agent_id: "",
      knowledge_points: "",
      teaching_objectives: "",
    },
  });

  const watchedTitle = form.watch("title") || "";
  const watchedKnowledgePoints = form.watch("knowledge_points") || "";
  const parsedKnowledgePoints = useMemo(
    () => parseKnowledgePoints(watchedKnowledgePoints),
    [watchedKnowledgePoints],
  );

  useEffect(() => {
    if (!isNew && id) {
      void navigate(`/admin/assessment/${id}/questions`, { replace: true });
    }
  }, [id, isNew, navigate]);

  const loadAgents = useCallback(async () => {
    try {
      setAgentsLoading(true);
      setAgentsError(null);
      const resp = await aiAgentsApi.getAgents({ limit: 100 });
      if (resp.success) {
        setAgents(resp.data.items);
      } else {
        setAgentsError("智能体列表加载失败，请重试");
      }
    } catch (e) {
      logger.error("加载智能体失败:", e);
      setAgentsError("智能体列表加载失败，请检查网络后重试");
    } finally {
      setAgentsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isNew) {
      void loadAgents();
    }
  }, [isNew, loadAgents]);

  const onSubmit = async (values: FormValues) => {
    const agentId = Number(values.agent_id);
    if (!Number.isFinite(agentId)) {
      showMessage.error("请选择智能体");
      return;
    }

    try {
      setSaving(true);
      const kps = parseKnowledgePoints(values.knowledge_points);

      const config = await assessmentConfigApi.create({
        title: values.title.trim(),
        grade: values.grade || undefined,
        agent_id: agentId,
        knowledge_points: JSON.stringify(kps),
        teaching_objectives: values.teaching_objectives?.trim() || undefined,
        question_config: JSON.stringify({}),
      });
      showMessage.success("创建成功");
      void navigate(`/admin/assessment/${config.id}/questions`, { replace: true });
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "创建失败";
      showMessage.error(message || "创建失败");
    } finally {
      setSaving(false);
    }
  };

  if (!isNew) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center justify-center gap-3 py-24 text-sm text-text-secondary">
        <Loader2 className="h-6 w-6 animate-spin text-text-tertiary" />
        <span>正在进入测评题库管理…</span>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl py-2">
      <div className="overflow-hidden rounded-[var(--ws-radius-md)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-6 py-4">
          <div className="min-w-0">
            <h2 className="m-0 text-base font-semibold text-text-base">测评基础配置</h2>
            <p className="mt-0.5 text-xs text-text-tertiary">
              设置测评名称、关联智能体与核心知识点，创建后即可编排固定题与自适应题
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center rounded-[var(--ws-radius-pill)] bg-[var(--ws-color-surface-2)] px-2.5 py-1 text-xs font-medium text-text-secondary">
            步骤 1 / 2 · 基本信息
          </span>
        </div>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <div className="divide-y divide-[var(--ws-color-border-secondary)]">
              {/* 分区一：基础信息 */}
              <section className="space-y-4 px-6 py-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-sm font-semibold text-text-base">基础信息</h3>
                  <span className="text-xs text-text-tertiary">用于课堂发布识别与 AI 评分路由</span>
                </div>

                <FormField
                  control={form.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <FormLabel className="text-xs font-medium text-text-secondary">
                          测评标题 <span className="text-destructive" aria-hidden="true">*</span>
                        </FormLabel>
                        <span className="text-xs tabular-nums text-text-tertiary">
                          {watchedTitle.length} / {TITLE_MAX_LENGTH}
                        </span>
                      </div>
                      <FormControl>
                        <Input
                          placeholder="如：Python 循环结构随堂测评"
                          maxLength={TITLE_MAX_LENGTH}
                          disabled={saving}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="grade"
                    render={({ field }) => (
                      <FormItem className="space-y-1.5">
                        <FormLabel className="text-xs font-medium text-text-secondary">
                          适用年级
                        </FormLabel>
                        <Select
                          value={field.value || "__none__"}
                          onValueChange={(v) => field.onChange(v === "__none__" ? "" : v)}
                          disabled={saving}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="选择年级（可选）" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="__none__">不设置</SelectItem>
                            {GRADE_OPTIONS.map((g) => (
                              <SelectItem key={g} value={g}>
                                {g}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                        <p className="text-xs text-text-tertiary">用于筛选与 AI 题目难度参考</p>
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="agent_id"
                    render={({ field }) => (
                      <FormItem className="space-y-1.5">
                        <FormLabel className="text-xs font-medium text-text-secondary">
                          关联智能体 <span className="text-destructive" aria-hidden="true">*</span>
                        </FormLabel>
                        <Select
                          value={field.value || undefined}
                          onValueChange={field.onChange}
                          disabled={saving || agentsLoading || agents.length === 0}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue
                                placeholder={
                                  agentsLoading
                                    ? "正在加载智能体…"
                                    : agents.length === 0
                                      ? "暂无可用智能体"
                                      : "选择智能体"
                                }
                              />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {agents.map((a) => (
                              <SelectItem key={a.id} value={String(a.id)}>
                                {a.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                        <p className="text-xs text-text-tertiary">用于 AI 辅助出题、自动评分与学情诊断</p>
                      </FormItem>
                    )}
                  />
                </div>

                {agentsError && (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] border-l-2 border-l-destructive bg-[var(--ws-color-surface-2)] px-3.5 py-2.5 text-xs text-text-secondary"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
                      {agentsError}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void loadAgents()}
                      disabled={agentsLoading}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      重新加载
                    </Button>
                  </div>
                )}
              </section>

              {/* 分区二：教学范围 */}
              <section className="space-y-4 px-6 py-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="m-0 text-sm font-semibold text-text-base">教学范围</h3>
                  <span className="text-xs text-text-tertiary">选填，帮助生成更贴合课堂的题目</span>
                </div>

                <FormField
                  control={form.control}
                  name="knowledge_points"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <FormLabel className="text-xs font-medium text-text-secondary">
                          核心知识点
                        </FormLabel>
                        {parsedKnowledgePoints.length > 0 && (
                          <span className="text-xs tabular-nums text-text-tertiary">
                            已识别 {parsedKnowledgePoints.length} 项
                          </span>
                        )}
                      </div>
                      <FormControl>
                        <Input
                          placeholder="如：for循环、while循环、循环终止条件"
                          disabled={saving}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                      <p className="text-xs text-text-tertiary">
                        使用逗号、顿号或空格分隔，自动去重用于知识点掌握度统计
                      </p>
                      {parsedKnowledgePoints.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1" aria-label="已识别知识点预览">
                          {parsedKnowledgePoints.map((kp) => (
                            <span
                              key={kp}
                              className="inline-flex items-center rounded-[var(--ws-radius-pill)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-2.5 py-0.5 text-xs text-text-secondary"
                            >
                              {kp}
                            </span>
                          ))}
                        </div>
                      )}
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="teaching_objectives"
                  render={({ field }) => (
                    <FormItem className="space-y-1.5">
                      <FormLabel className="text-xs font-medium text-text-secondary">
                        教学目标
                      </FormLabel>
                      <FormControl>
                        <Textarea
                          rows={4}
                          placeholder="描述本节课需要学生掌握的核心能力或常见易错点，AI 出题时会参考"
                          disabled={saving}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </section>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] px-6 py-4">
              <span className="text-xs text-text-tertiary">
                带 <span className="text-destructive" aria-hidden="true">*</span> 为必填项，提交后将自动进入题库管理
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void navigate("/admin/assessment")}
                  disabled={saving}
                >
                  取消
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  创建测评
                </Button>
              </div>
            </div>
          </form>
        </Form>
      </div>
    </div>
  );
};

export default EditorPage;
