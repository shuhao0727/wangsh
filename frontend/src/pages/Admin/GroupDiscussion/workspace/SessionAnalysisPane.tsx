/**
 * 小组讨论管理工作台 — 右侧单会话智能分析参数、结果展示与历史记录区
 */
import type React from "react";
import type { Dispatch, SetStateAction } from "react";
import dayjs from "dayjs";
import { Copy, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { stripMarkdownPreview } from "@/utils/stripMarkdownPreview";
import type { AIAgent, GroupDiscussionAdminAnalysis } from "@services/agents";
import EmptyState from "@components/Common/EmptyState";
import LazyMarkdownContent from "@components/Common/LazyMarkdownContent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  ANALYSIS_TYPE_META,
  SINGLE_ANALYSIS_TEMPLATES,
  type AnalysisFormState,
} from "../constants";

interface SessionAnalysisPaneProps {
  agents: AIAgent[];
  agentNameById: Map<number, string>;
  analysisForm: AnalysisFormState;
  setAnalysisForm: Dispatch<SetStateAction<AnalysisFormState>>;
  analysisLoading: boolean;
  analysisResult: string;
  analyses: GroupDiscussionAdminAnalysis[];
  analysesLoading: boolean;
  analysesError: boolean;
  selectedHistoryId: number | null;
  onRetryAnalyses: () => void;
  onSelectHistory: (analysis: GroupDiscussionAdminAnalysis) => void;
  onCopyResult: (text: string) => void;
}

export const SessionAnalysisPane: React.FC<SessionAnalysisPaneProps> = ({
  agents,
  agentNameById,
  analysisForm,
  setAnalysisForm,
  analysisLoading,
  analysisResult,
  analyses,
  analysesLoading,
  analysesError,
  selectedHistoryId,
  onRetryAnalyses,
  onSelectHistory,
  onCopyResult,
}) => {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
      <div className="divide-y divide-[var(--ws-color-border-secondary)]">
        {/* 分析参数配置区 */}
        <section aria-label="分析参数配置" className="pb-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="gd-analysis-agent"
                className="block text-xs font-medium text-text-secondary"
              >
                使用智能体
              </label>
              <Select
                value={analysisForm.agentId || "__none__"}
                onValueChange={(value) =>
                  setAnalysisForm((prev) => ({
                    ...prev,
                    agentId: value === "__none__" ? "" : value,
                  }))
                }
              >
                <SelectTrigger
                  id="gd-analysis-agent"
                  className="h-[var(--ws-control-height)] text-sm"
                >
                  <SelectValue placeholder="请选择智能体" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" className="text-sm">
                    请选择智能体
                  </SelectItem>
                  {(agents || []).map((agent) => (
                    <SelectItem key={agent.id} value={String(agent.id)} className="text-sm">
                      {`${agent.agent_name || agent.name}（${agent.agent_type}）`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="gd-analysis-type"
                className="block text-xs font-medium text-text-secondary"
              >
                分析类型
              </label>
              <Select
                value={analysisForm.analysisType}
                onValueChange={(value) =>
                  setAnalysisForm((prev) => ({
                    ...prev,
                    analysisType: value,
                  }))
                }
              >
                <SelectTrigger
                  id="gd-analysis-type"
                  className="h-[var(--ws-control-height)] text-sm"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="learning_topics" className="text-sm">
                    学习主题
                  </SelectItem>
                  <SelectItem value="question_chain" className="text-sm">
                    问题链条
                  </SelectItem>
                  <SelectItem value="timeline" className="text-sm">
                    时间线（3分钟桶）
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-text-tertiary">快捷模板</span>
            {SINGLE_ANALYSIS_TEMPLATES.map((tpl) => (
              <Button
                key={tpl.label}
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setAnalysisForm((prev) => ({
                    ...prev,
                    prompt: tpl.prompt,
                  }))
                }
              >
                {tpl.label}
              </Button>
            ))}
            {analysisForm.prompt ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-text-tertiary hover:text-text-base"
                onClick={() => setAnalysisForm((prev) => ({ ...prev, prompt: "" }))}
              >
                清空
              </Button>
            ) : null}
          </div>

          <div className="mt-3 space-y-1.5">
            <label
              htmlFor="gd-analysis-prompt"
              className="block text-xs font-medium text-text-secondary"
            >
              自定义 Prompt（可选）
            </label>
            <Textarea
              id="gd-analysis-prompt"
              rows={2}
              placeholder="留空则使用默认模板"
              value={analysisForm.prompt}
              onChange={(e) =>
                setAnalysisForm((prev) => ({
                  ...prev,
                  prompt: e.target.value,
                }))
              }
            />
          </div>
        </section>

        {/* 分析结果展示区 */}
        <section aria-label="分析结果" className="py-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="m-0 text-sm font-medium text-text-base">分析结果</h3>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!analysisResult}
              onClick={() => onCopyResult(analysisResult)}
            >
              <Copy className="h-3.5 w-3.5" />
              复制
            </Button>
          </div>

          {analysisLoading ? (
            <div className="flex items-center gap-2.5 rounded-[var(--ws-radius-sm)] bg-primary-soft px-4 py-3 text-sm text-primary">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>正在调用智能体生成分析结果，请稍候...</span>
            </div>
          ) : analysisResult ? (
            <div className="overflow-x-auto rounded-[var(--ws-radius-sm)] bg-surface-2 px-4 py-3.5">
              <LazyMarkdownContent content={analysisResult} className="text-sm leading-6" />
            </div>
          ) : (
            <p className="m-0 text-sm text-text-tertiary">
              暂无分析结果，配置参数后点击右上角「开始分析」或从下方历史记录查看。
            </p>
          )}
        </section>

        {/* 历史分析记录 */}
        <section aria-label="历史分析记录" className="pt-5">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="m-0 text-sm font-medium text-text-base">历史分析</h3>
              <span className="font-mono text-xs tabular-nums text-text-tertiary">
                {analyses.length} 条
              </span>
            </div>
          </div>

          {analysesLoading ? (
            <div className="space-y-2" role="status" aria-label="加载历史分析中">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : analysesError ? (
            <EmptyState
              variant="error"
              description="加载历史分析失败"
              action={
                <Button type="button" variant="outline" size="sm" onClick={onRetryAnalyses}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  重试
                </Button>
              }
            />
          ) : analyses.length === 0 ? (
            <p className="m-0 text-sm text-text-tertiary">暂无历史分析记录</p>
          ) : (
            <div className="divide-y divide-[var(--ws-color-border-secondary)]">
              {analyses.map((analysis) => {
                const typeMeta = ANALYSIS_TYPE_META[analysis.analysis_type];
                const isViewing = selectedHistoryId === analysis.id;
                const previewText = stripMarkdownPreview(
                  analysis.result_text,
                  "点击查看分析结果",
                );

                return (
                  <button
                    key={analysis.id}
                    type="button"
                    onClick={() => onSelectHistory(analysis)}
                    className={cn(
                      "relative flex w-full flex-col gap-1 rounded-[var(--ws-radius-sm)] px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isViewing
                        ? "bg-primary-soft before:absolute before:inset-y-2 before:left-0.5 before:w-[0.1875rem] before:rounded-full before:bg-primary"
                        : "bg-transparent hover:bg-[var(--ws-table-row-hover)]",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Badge variant={typeMeta?.variant ?? "neutral"}>
                          {typeMeta?.label ?? analysis.analysis_type}
                        </Badge>
                        <span className="truncate text-sm font-medium text-text-base">
                          {agentNameById.get(analysis.agent_id) ||
                            `智能体 #${analysis.agent_id}`}
                        </span>
                      </div>
                      <time
                        dateTime={analysis.created_at}
                        className="shrink-0 font-mono text-xs tabular-nums text-text-tertiary"
                      >
                        {dayjs(analysis.created_at).format("YYYY-MM-DD HH:mm")}
                      </time>
                    </div>
                    <p className="m-0 line-clamp-1 text-xs text-text-secondary">
                      {previewText}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
