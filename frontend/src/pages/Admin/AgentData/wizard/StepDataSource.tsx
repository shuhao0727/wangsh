/**
 * 新建任务分析向导 — Step 1：选择数据源
 */
import type React from "react";
import dayjs from "dayjs";
import { AlertCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BUCKET_OPTIONS,
  CONTROL_SURFACE_CLASS,
  FIELD_HINT_CLASS,
  FIELD_LABEL_CLASS,
  FOCUS_RING_CLASS,
  type AgentOption,
  type RecentActivity,
  type VolumePreviewState,
} from "./types";
import { VolumePreviewBanner } from "./VolumePreviewBanner";

interface StepDataSourceProps {
  agentId: string;
  onAgentIdChange: (value: string) => void;
  agentOptions: AgentOption[];
  agentsLoading: boolean;
  agentsError: string;
  recentActivity: RecentActivity;
  onApplyRecentActivity: () => void;
  className: string;
  onClassNameChange: (value: string) => void;
  startDate: string;
  onStartDateChange: (value: string) => void;
  endDate: string;
  onEndDateChange: (value: string) => void;
  dateRangeInvalid: boolean;
  bucketSeconds: number;
  onBucketSecondsChange: (value: number) => void;
  volumePreview: VolumePreviewState;
  onRefreshVolume: () => void;
}

export const StepDataSource: React.FC<StepDataSourceProps> = ({
  agentId,
  onAgentIdChange,
  agentOptions,
  agentsLoading,
  agentsError,
  recentActivity,
  onApplyRecentActivity,
  className,
  onClassNameChange,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  dateRangeInvalid,
  bucketSeconds,
  onBucketSecondsChange,
  volumePreview,
  onRefreshVolume,
}) => {
  return (
    <section aria-labelledby="wizard-step-1-title" className="space-y-6">
      <div className="border-b border-[var(--ws-color-border-secondary)] pb-4">
        <h2 id="wizard-step-1-title" className="text-base font-medium text-text-base">
          选择数据源
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          确定热点诊断的目标智能体、班级范围、日期区间与时间桶统计粒度。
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
            onValueChange={(v) => onAgentIdChange(v === "__empty__" ? "" : v)}
            disabled={agentsLoading && agentOptions.length === 0}
          >
            <SelectTrigger
              id="wizard-source-agent"
              aria-label="数据来源智能体"
              className={`mt-1.5 ${CONTROL_SURFACE_CLASS}`}
            >
              <SelectValue
                placeholder={agentsLoading ? "正在加载智能体列表..." : "请选择智能体"}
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
                onClick={onApplyRecentActivity}
              >
                填入该时段
              </button>
            </div>
          ) : (
            <p className={FIELD_HINT_CLASS}>选择承载课堂学生提问记录的对话智能体。</p>
          )}
        </div>

        <div>
          <label htmlFor="wizard-class-name" className={FIELD_LABEL_CLASS}>
            班级
            <span className="ml-1 text-xs font-normal text-text-tertiary">（可选）</span>
          </label>
          <Input
            id="wizard-class-name"
            aria-label="班级"
            placeholder="全部班级，例如：高一(3)班"
            value={className}
            onChange={(e) => onClassNameChange(e.target.value)}
            className={`mt-1.5 ${CONTROL_SURFACE_CLASS}`}
          />
          <p className={FIELD_HINT_CLASS}>留空表示统计所选智能体的全部班级对话记录。</p>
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
            onChange={(e) => onStartDateChange(e.target.value)}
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
            onChange={(e) => onEndDateChange(e.target.value)}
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
                  onClick={() => onBucketSecondsChange(opt.value)}
                  className={`inline-flex h-9 items-center justify-center px-4 font-mono text-sm font-medium tabular-nums transition-colors ${FOCUS_RING_CLASS} ${
                    idx > 0 ? "border-l border-[var(--ws-color-border-secondary)]" : ""
                  } ${
                    selected
                      ? "bg-primary-soft text-primary"
                      : "bg-surface text-text-secondary hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <VolumePreviewBanner
        agentId={agentId}
        dateRangeInvalid={dateRangeInvalid}
        volumePreview={volumePreview}
        recentActivity={recentActivity}
        className={className}
        compact
        onRefresh={onRefreshVolume}
        onApplyRecentActivity={onApplyRecentActivity}
      />
    </section>
  );
};
