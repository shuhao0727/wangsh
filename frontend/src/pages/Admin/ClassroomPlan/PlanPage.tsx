// 课堂计划 - 独立页面
import { showMessage } from "@/lib/toast";
import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import type { DragEndEvent } from "@dnd-kit/core";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  GripVertical,
  ListOrdered,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  SkipForward,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  isPlanNotFoundError,
  planApi,
  type Plan,
  type PlanItem,
} from "@services/classroomPlan";
import { classroomApi, type Activity, type ActivityStats } from "@services/classroom";
import { AdminPage } from "@components/Admin";
import { ConfirmDialog } from "@components/Common/ConfirmDialog";
import { ActivityDetailDrawer } from "@components/ActivityDetailDrawer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { PAGE_SIZE_OPTIONS } from "@/constants/tableDefaults";
import { cn } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import {
  usePlansList,
  useDeletePlan,
} from "@hooks/queries/useClassroomPlanQuery";
import { queryKeys } from "@hooks/queries/queryKeys";

const ACTIVITY_FETCH_BATCH_SIZE = 100;
const PLAN_NOT_FOUND_MESSAGE = "该计划已被删除或不存在，列表已刷新";

const parseErr = (e: unknown, fallback = "操作失败") => {
  const err = e as
    | { response?: { data?: { detail?: unknown } }; message?: unknown }
    | null
    | undefined;
  return String(err?.response?.data?.detail || err?.message || fallback);
};

const formatStepIndex = (index: number) => String(index + 1).padStart(2, "0");

const STATUS_MAP: Record<string, { label: string; dot: string; pillClass: string; live?: boolean }> = {
  draft: {
    label: "草稿",
    dot: "bg-[var(--ws-color-warning)]",
    pillClass: "border-transparent bg-warning-soft text-[var(--ws-color-warning)]",
  },
  pending: {
    label: "待开始",
    dot: "bg-[var(--ws-color-info)]",
    pillClass: "border-transparent bg-[var(--ws-color-info-soft)] text-[var(--ws-color-info)]",
  },
  active: {
    label: "进行中",
    dot: "bg-[var(--ws-color-success)]",
    pillClass: "border-transparent bg-success-soft text-success font-medium",
    live: true,
  },
  ended: {
    label: "已结束",
    dot: "bg-[var(--ws-color-text-tertiary)] opacity-65",
    pillClass: "border-[var(--ws-color-border-secondary)] bg-surface-2 text-text-secondary",
  },
};

const ACTIVITY_TYPE_MAP: Record<string, { label: string; variant: React.ComponentProps<typeof Badge>["variant"] }> = {
  vote: { label: "投票", variant: "info" },
  fill_blank: { label: "填空", variant: "violet" },
};

const FilterOption = {
  all: "__all__",
} as const;

const itemStatusToActivityStatus = (status: "pending" | "active" | "ended"): Activity["status"] => {
  if (status === "active") return "active";
  if (status === "ended") return "ended";
  return "draft";
};

const makeActivityFromPlanItem = (item: PlanItem): Activity => {
  const now = new Date().toISOString();
  return {
    id: item.activity?.id ?? item.activity_id,
    activity_type: item.activity?.activity_type === "fill_blank" ? "fill_blank" : "vote",
    title: item.activity?.title || `活动 ${item.activity_id}`,
    options: item.activity?.options ?? [],
    correct_answer: item.activity?.correct_answer ?? null,
    allow_multiple: Boolean(item.activity?.allow_multiple),
    time_limit: Number(item.activity?.time_limit || 60),
    status: itemStatusToActivityStatus(item.status),
    started_at: null,
    ended_at: null,
    created_by: 1,
    created_at: now,
    response_count: item.activity?.status === "ended" ? undefined : 0,
    analysis_status: null,
    analysis_result: null,
    analysis_context: null,
  };
};

type PlanFormSubmitPayload = {
  title: string;
  selectedIds: number[];
};

const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const item = STATUS_MAP[status] || {
    label: status,
    dot: "bg-[var(--ws-color-text-tertiary)]",
    pillClass: "border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface-2)] text-text-secondary",
    live: false,
  };
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs", item.pillClass)}>
      {item.live ? (
        <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
        </span>
      ) : (
        <span className={cn("h-1.5 w-1.5 rounded-full", item.dot)} aria-hidden="true" />
      )}
      {item.label}
    </span>
  );
};

const ActivityTypeTag: React.FC<{ type?: string | null }> = ({ type }) => {
  const item = ACTIVITY_TYPE_MAP[String(type || "")];
  return (
    <Badge variant={item?.variant || "neutral"} className="shrink-0">
      {item?.label || "活动"}
    </Badge>
  );
};

const SortableItem: React.FC<{
  id: number;
  index: number;
  act: Activity | null | undefined;
  onRemove: () => void;
}> = ({ id, index, act, onRemove }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  const title = act?.title || `活动 ${id}`;

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex items-center gap-2.5 rounded-[var(--ws-radius-sm)] px-2.5 py-2 transition-colors",
        isDragging
          ? "bg-surface shadow-[shadow:var(--ws-nav-active-shadow)] ring-1 ring-inset ring-primary"
          : "bg-transparent hover:bg-[var(--ws-table-row-hover)]",
      )}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 20 : undefined,
      }}
    >
      <button
        {...attributes}
        {...listeners}
        type="button"
        className="inline-flex h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] shrink-0 cursor-grab appearance-none items-center justify-center rounded-[var(--ws-radius-sm)] border-0 bg-transparent text-text-tertiary transition-colors hover:bg-[var(--ws-color-hover-bg)] hover:text-text-base active:cursor-grabbing"
        aria-label={`拖动排序 ${title}`}
        title="拖动排序"
      >
        <GripVertical className="h-4 w-4" />
      </button>
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 font-mono text-xs font-semibold tabular-nums text-text-secondary">
        {formatStepIndex(index)}
      </span>
      <ActivityTypeTag type={act?.activity_type} />
      <span className="min-w-0 flex-1 truncate text-sm text-text-base">{title}</span>
      {act ? (
        <span className="hidden shrink-0 font-mono text-xs tabular-nums text-text-tertiary sm:inline">
          {act.time_limit > 0 ? `${act.time_limit}s` : "不限时"}
        </span>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onRemove}
        className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] shrink-0 text-text-tertiary hover:bg-error-soft hover:text-destructive"
        aria-label={`移除活动 ${title}`}
        title="移除"
      >
        <X className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
};

interface PlanFormPanelProps {
  editing: Plan | null;
  activities: Activity[];
  loadingActivities: boolean;
  onCancel: () => void;
  onSubmit: (payload: PlanFormSubmitPayload) => Promise<void> | void;
  onRequestError: (error: unknown, planId: number) => boolean;
}

const PlanFormPanel: React.FC<PlanFormPanelProps> = ({
  editing,
  activities,
  loadingActivities,
  onCancel,
  onSubmit,
  onRequestError,
}) => {
  const [title, setTitle] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    setSearch("");
    setTypeFilter(undefined);
    setStatusFilter(undefined);

    if (editing) {
      setTitle(editing.title);
      setSelectedIds(
        [...editing.items]
          .sort((a, b) => a.order_index - b.order_index)
          .map((it) => it.activity_id),
      );
      return;
    }

    setTitle("");
    setSelectedIds([]);
  }, [editing]);

  const editingActMap = Object.fromEntries(
    (editing?.items || []).map((it) => [it.activity_id, it.activity]).filter(([, activity]) => activity),
  );
  const actMap: Record<number, Activity> = {
    ...editingActMap,
    ...Object.fromEntries(activities.map((activity) => [activity.id, activity])),
  };

  const hasFilters = Boolean(search.trim() || typeFilter || statusFilter);

  const filtered = activities.filter((activity) => {
    if (typeFilter && activity.activity_type !== typeFilter) return false;
    if (statusFilter && activity.status !== statusFilter) return false;
    if (search.trim() && !activity.title.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

  const toggleActivity = (activityId: number) => {
    setSelectedIds((prev) =>
      prev.includes(activityId)
        ? prev.filter((id) => id !== activityId)
        : [...prev, activityId],
    );
  };

  const resetFilters = () => {
    setSearch("");
    setTypeFilter(undefined);
    setStatusFilter(undefined);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setSelectedIds((ids) => {
        const oldIndex = ids.indexOf(active.id as number);
        const newIndex = ids.indexOf(over.id as number);
        return arrayMove(ids, oldIndex, newIndex);
      });
    }
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      showMessage.warning("请输入计划标题");
      return;
    }
    if (selectedIds.length === 0) {
      showMessage.warning("请至少选择一个活动");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        selectedIds: [...selectedIds],
      });
    } catch (e: unknown) {
      if (!editing || !onRequestError(e, editing.id)) {
        showMessage.error(parseErr(e));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0 border-b border-[var(--ws-color-border-secondary)] px-5 py-3.5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor="classroom-plan-title"
            className="text-xs font-medium text-text-secondary"
          >
            计划标题
          </label>
          <span className="font-mono text-xs tabular-nums text-text-tertiary">
            {title.length} / 200
          </span>
        </div>
        <Input
          id="classroom-plan-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="例如：第3章课堂练习"
          maxLength={200}
          className="h-[var(--ws-control-height)]"
        />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[var(--ws-color-border-secondary)] overflow-hidden lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        <div className="flex min-h-0 flex-col overflow-hidden">
          <div className="shrink-0 space-y-2.5 border-b border-[var(--ws-color-border-secondary)] px-5 py-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-text-base">选择活动</h3>
              <span className="font-mono text-xs tabular-nums text-text-tertiary">
                共 {filtered.length} 项 · 点击勾选
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-tertiary"
                  aria-hidden="true"
                />
                <Input
                  aria-label="搜索活动"
                  placeholder="搜索活动标题"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={cn(
                    "h-[var(--ws-control-height)] pl-[var(--ws-search-input-padding-start)]",
                    search && "pr-8",
                  )}
                />
                {search ? (
                  <button
                    type="button"
                    aria-label="清空活动搜索"
                    title="清空搜索"
                    onClick={() => setSearch("")}
                    className="absolute right-2 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border-0 bg-transparent text-text-tertiary transition-colors hover:bg-[var(--ws-color-surface-3)] hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Select
                  value={typeFilter ?? FilterOption.all}
                  onValueChange={(value) => setTypeFilter(value === FilterOption.all ? undefined : value)}
                >
                  <SelectTrigger
                    aria-label="筛选活动类型"
                    className="h-[var(--ws-control-height)] w-full"
                  >
                    <SelectValue placeholder="类型" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={FilterOption.all}>全部类型</SelectItem>
                    <SelectItem value="vote">投票</SelectItem>
                    <SelectItem value="fill_blank">填空</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={statusFilter ?? FilterOption.all}
                  onValueChange={(value) => setStatusFilter(value === FilterOption.all ? undefined : value)}
                >
                  <SelectTrigger
                    aria-label="筛选活动状态"
                    className="h-[var(--ws-control-height)] w-full"
                  >
                    <SelectValue placeholder="状态" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={FilterOption.all}>全部状态</SelectItem>
                    <SelectItem value="draft">草稿</SelectItem>
                    <SelectItem value="active">进行中</SelectItem>
                    <SelectItem value="ended">已结束</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-2">
            {loadingActivities ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-text-tertiary">
                <Loader2 className="h-4 w-4 animate-spin" />
                正在加载活动...
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                <span className="text-sm text-text-tertiary">
                  {hasFilters ? "没有符合筛选条件的活动" : "暂无可选活动"}
                </span>
                {hasFilters ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-primary hover:bg-primary-soft hover:text-primary"
                    onClick={resetFilters}
                  >
                    清空筛选
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                {filtered.map((activity) => {
                  const checked = selectedIds.includes(activity.id);
                  const isActive = activity.status === "active";
                  const checkboxId = `plan-activity-pick-${activity.id}`;
                  return (
                    <label
                      key={activity.id}
                      htmlFor={checkboxId}
                      title={isActive ? "进行中的活动暂不可加入计划" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-[var(--ws-radius-sm)] px-2.5 py-2.5 transition-colors",
                        isActive ? "cursor-not-allowed opacity-55" : "cursor-pointer",
                        checked
                          ? "bg-[var(--ws-table-row-selected)]"
                          : !isActive && "hover:bg-[var(--ws-table-row-hover)]",
                      )}
                    >
                      <Checkbox
                        id={checkboxId}
                        checked={checked}
                        disabled={isActive}
                        onCheckedChange={() => {
                          if (isActive) return;
                          toggleActivity(activity.id);
                        }}
                        aria-label={`选择活动 ${activity.title}`}
                      />
                      <ActivityTypeTag type={activity.activity_type} />
                      <span className="min-w-0 flex-1 truncate text-sm text-text-base">
                        {activity.title}
                      </span>
                      <StatusBadge status={activity.status} />
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-col overflow-hidden">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-5 py-3">
            <h3 className="text-sm font-semibold text-text-base">已选步骤</h3>
            <span className="font-mono text-xs tabular-nums text-text-tertiary">
              拖动排序 · 共 {selectedIds.length} 项
            </span>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-2">
            {selectedIds.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-text-tertiary">
                从左侧勾选活动以编排步骤顺序
              </div>
            ) : (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={selectedIds} strategy={verticalListSortingStrategy}>
                  <div className="divide-y divide-[var(--ws-color-border-secondary)]">
                    {selectedIds.map((id, idx) => (
                      <SortableItem
                        key={id}
                        id={id}
                        index={idx}
                        act={actMap[id]}
                        onRemove={() => setSelectedIds((prev) => prev.filter((value) => value !== id))}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] bg-surface px-5 py-3">
        <span className="text-xs text-text-tertiary">
          已编排{" "}
          <strong className="font-mono font-semibold tabular-nums text-text-secondary">
            {selectedIds.length}
          </strong>{" "}
          个步骤
        </span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            取消
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {editing ? "保存修改" : "创建计划"}
          </Button>
        </div>
      </div>
    </div>
  );
};

interface ConsolePanelProps {
  plan: Plan;
  onBack?: () => void;
  onCollapse: () => void;
  onEditPlan: (plan: Plan) => void;
  onDeletePlan: (id: number) => void;
  onRefresh: (id: number) => Promise<void>;
  onStartPlan: (id: number) => Promise<void>;
  onNextItem: (id: number) => Promise<void>;
  onEndPlan: (id: number) => Promise<void>;
  onResetPlan: (id: number) => Promise<void>;
  onStartItem: (planId: number, itemId: number) => Promise<void>;
  onEndItem: (planId: number, itemId: number) => Promise<void>;
  onRestartItem: (planId: number, itemId: number) => Promise<void>;
  onUpdateItemTime: (planId: number, itemId: number, timeLimit: number) => Promise<void>;
  onRequestError: (error: unknown, planId: number) => boolean;
}

const PlanConsolePanel: React.FC<ConsolePanelProps> = ({
  plan,
  onBack,
  onCollapse,
  onEditPlan,
  onDeletePlan,
  onRefresh,
  onStartPlan,
  onNextItem,
  onEndPlan,
  onResetPlan,
  onStartItem,
  onEndItem,
  onRestartItem,
  onUpdateItemTime,
  onRequestError,
}) => {
  const [loading, setLoading] = useState<string | null>(null);
  const [editTimeId, setEditTimeId] = useState<number | null>(null);
  const [editTimeVal, setEditTimeVal] = useState<number>(60);
  const [drawerActivity, setDrawerActivity] = useState<Activity | null>(null);
  const [drawerStats, setDrawerStats] = useState<ActivityStats | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    key: string;
    destructive?: boolean;
    fn: () => Promise<unknown>;
  } | null>(null);
  const detailReqSeqRef = useRef(0);

  useEffect(() => {
    setEditTimeId(null);
  }, [plan.id]);

  const items = useMemo(
    () => [...plan.items].sort((a, b) => a.order_index - b.order_index),
    [plan.items],
  );

  const activeCount = useMemo(
    () => items.filter((item) => item.status === "active").length,
    [items],
  );
  const endedCount = useMemo(
    () => items.filter((item) => item.status === "ended").length,
    [items],
  );
  const pendingCount = useMemo(
    () => items.filter((item) => item.status === "pending").length,
    [items],
  );

  const openDetail = async (item: PlanItem) => {
    const reqSeq = ++detailReqSeqRef.current;
    const fallbackActivity = makeActivityFromPlanItem(item);
    setDrawerActivity(fallbackActivity);
    setDrawerStats(null);
    setDetailLoading(true);
    try {
      const detail = await classroomApi.getDetail(item.activity_id);
      if (detailReqSeqRef.current !== reqSeq) return;
      setDrawerActivity(detail);
      setDrawerStats(detail.stats ?? null);
    } catch (e: unknown) {
      if (detailReqSeqRef.current !== reqSeq) return;
      showMessage.error(parseErr(e, "加载活动详情失败"));
    } finally {
      if (detailReqSeqRef.current === reqSeq) {
        setDetailLoading(false);
      }
    }
  };

  const doAction = async (key: string, fn: () => Promise<unknown>) => {
    setLoading(key);
    try {
      await fn();
      await onRefresh(plan.id);
    } catch (e: unknown) {
      if (!onRequestError(e, plan.id)) {
        showMessage.error(parseErr(e));
      }
    } finally {
      setLoading(null);
    }
  };

  const handleUpdateTime = async (item: PlanItem) => {
    const timeKey = `time-${item.id}`;
    setLoading(timeKey);
    try {
      await onUpdateItemTime(plan.id, item.id, editTimeVal);
      showMessage.success("时间已更新");
      setEditTimeId(null);
    } catch (e: unknown) {
      if (!onRequestError(e, plan.id)) {
        showMessage.error(parseErr(e));
      }
    } finally {
      setLoading(null);
    }
  };

  const handleRefresh = async () => {
    setLoading("refresh-plan");
    try {
      await onRefresh(plan.id);
      showMessage.success("已刷新");
    } catch (e: unknown) {
      if (!onRequestError(e, plan.id)) {
        showMessage.error(parseErr(e));
      }
    } finally {
      setLoading(null);
    }
  };

  const confirmRun = (
    message: string,
    key: string,
    fn: () => Promise<unknown>,
    destructive = false,
  ) => {
    setConfirmState({ message, key, destructive, fn });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[var(--ws-color-border-secondary)] bg-surface px-5 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {onBack ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-[var(--ws-control-height)] w-[var(--ws-control-height)] shrink-0 lg:hidden"
              onClick={onBack}
              aria-label="返回计划列表"
              title="返回计划列表"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          ) : null}
          <h2 className="truncate text-lg font-semibold text-text-base">{plan.title}</h2>
          <StatusBadge status={plan.status} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            {plan.status !== "active" ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => onEditPlan(plan)}
                disabled={loading !== null}
              >
                <Pencil className="h-4 w-4" />
                编辑
              </Button>
            ) : null}

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => {
                void handleRefresh();
              }}
              disabled={loading !== null}
              aria-label="刷新计划状态"
              title="刷新"
            >
              <RefreshCw className={cn("h-4 w-4", loading === "refresh-plan" && "animate-spin")} />
            </Button>

            {plan.status !== "active" ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-text-secondary hover:bg-error-soft hover:text-destructive"
                onClick={() => onDeletePlan(plan.id)}
                disabled={loading !== null}
                aria-label={`删除计划 ${plan.title}`}
                title="删除计划"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            ) : null}
          </div>

          <span
            className="hidden h-5 w-px bg-[var(--ws-color-border-secondary)] sm:inline-block"
            aria-hidden="true"
          />

          <div className="flex items-center gap-2">
            {plan.status === "draft" ? (
              <Button
                type="button"
                onClick={() => confirmRun("启动计划？", "start-plan", () => onStartPlan(plan.id))}
                disabled={loading !== null}
              >
                {loading === "start-plan" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                启动计划
              </Button>
            ) : null}

            {plan.status === "active" && pendingCount > 0 ? (
              <Button
                type="button"
                onClick={() =>
                  confirmRun(
                    "推进到下一题？（当前进行中的题目将自动结束）",
                    "next-item",
                    () => onNextItem(plan.id),
                  )
                }
                disabled={loading !== null}
              >
                {loading === "next-item" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <SkipForward className="h-4 w-4" />
                )}
                下一题
              </Button>
            ) : null}

            {plan.status === "active" ? (
              <Button
                type="button"
                variant="destructive"
                onClick={() =>
                  confirmRun("强制结束整个计划？", "end-plan", () => onEndPlan(plan.id), true)
                }
                disabled={loading !== null}
              >
                {loading === "end-plan" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
                结束计划
              </Button>
            ) : null}

            {plan.status === "ended" ? (
              <Button
                type="button"
                onClick={() =>
                  confirmRun(
                    "重置计划？（所有题目恢复为待开始，计划状态变为草稿）",
                    "reset-plan",
                    () => onResetPlan(plan.id),
                  )
                }
                disabled={loading !== null}
              >
                {loading === "reset-plan" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                重置计划
              </Button>
            ) : null}

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden text-text-tertiary hover:text-text-base lg:inline-flex"
              onClick={onCollapse}
              aria-label="关闭计划面板"
              title="收起"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-5 py-2.5 text-sm">
        <dl className="m-0 flex flex-wrap items-center gap-x-5 gap-y-1.5" aria-label="计划进度摘要">
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <dt className="text-xs text-text-tertiary">编号</dt>
            <dd className="m-0 font-mono text-sm font-medium tabular-nums text-text-secondary">
              #{plan.id}
            </dd>
          </div>
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <dt className="text-xs text-text-tertiary">步骤</dt>
            <dd className="m-0 font-mono text-sm font-semibold tabular-nums text-text-base">
              {items.length}
            </dd>
          </div>
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
            <dt className="text-xs text-text-tertiary">进行中</dt>
            <dd
              className={cn(
                "m-0 font-mono text-sm font-semibold tabular-nums",
                activeCount > 0 ? "text-success" : "text-text-tertiary",
              )}
            >
              {activeCount}
            </dd>
          </div>
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                endedCount > 0 ? "bg-primary" : "bg-[var(--ws-color-text-tertiary)] opacity-65",
              )}
              aria-hidden="true"
            />
            <dt className="text-xs text-text-tertiary">已完成</dt>
            <dd className="m-0 font-mono text-sm font-semibold tabular-nums text-text-base">
              {endedCount} / {items.length}
            </dd>
          </div>
        </dl>

        {plan.status !== "active" ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-primary hover:bg-primary-soft hover:text-primary"
            onClick={() => onEditPlan(plan)}
          >
            <Plus className="h-3.5 w-3.5" />
            编排步骤
          </Button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <p className="m-0 text-sm text-text-tertiary">该计划暂无步骤题目</p>
            {plan.status !== "active" ? (
              <Button type="button" variant="outline" size="sm" onClick={() => onEditPlan(plan)}>
                <Plus className="h-3.5 w-3.5" />
                添加活动步骤
              </Button>
            ) : null}
          </div>
        ) : (
          <ol className="m-0 list-none divide-y divide-[var(--ws-color-border-secondary)] p-0">
            {items.map((item, idx) => {
              const isActive = item.status === "active";
              const isPending = item.status === "pending";
              const isEnded = item.status === "ended";
              const startKey = `start-${item.id}`;
              const endKey = `end-${item.id}`;
              const restartKey = `restart-${item.id}`;
              const timeKey = `time-${item.id}`;
              const isEditingTime = editTimeId === item.id;
              const itemTitle = item.activity?.title || `活动 ${item.activity_id}`;

              return (
                <li
                  key={item.id}
                  className={cn(
                    "relative rounded-[var(--ws-radius-sm)] px-3 py-3.5 transition-colors",
                    isActive
                      ? "bg-[var(--ws-table-row-selected)] pl-4 before:absolute before:inset-y-2.5 before:left-1 before:w-[0.1875rem] before:rounded-full before:bg-[var(--ws-color-primary)]"
                      : "bg-transparent hover:bg-[var(--ws-table-row-hover)]",
                  )}
                >
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span
                        className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums",
                          isActive
                            ? "bg-primary text-primary-foreground"
                            : isEnded
                              ? "bg-success-soft text-success"
                              : "bg-surface-2 text-text-secondary",
                        )}
                      >
                        {formatStepIndex(idx)}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <ActivityTypeTag type={item.activity?.activity_type} />
                          <span
                            className={cn(
                              "min-w-0 truncate text-base leading-snug",
                              isActive ? "font-semibold text-primary" : "font-medium text-text-base",
                            )}
                          >
                            {itemTitle}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-text-tertiary">
                          <StatusBadge status={item.status} />
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {item.activity?.time_limit ? `${item.activity.time_limit}s` : "不限时"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-10 sm:pl-0">
                      {isPending && plan.status === "active" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            confirmRun(
                              "开始该题？（当前进行中的题目将自动结束）",
                              startKey,
                              () => onStartItem(plan.id, item.id),
                            )
                          }
                          disabled={loading !== null}
                        >
                          {loading === startKey ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          开始
                        </Button>
                      ) : null}

                      {isActive ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={() =>
                            confirmRun("结束该题？", endKey, () => onEndItem(plan.id, item.id), true)
                          }
                          disabled={loading !== null}
                        >
                          {loading === endKey ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Square className="h-3.5 w-3.5" />
                          )}
                          结束
                        </Button>
                      ) : null}

                      {isEnded && plan.status === "active" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            confirmRun("重新开始该题？", restartKey, () => onRestartItem(plan.id, item.id))
                          }
                          disabled={loading !== null}
                        >
                          {loading === restartKey ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="h-3.5 w-3.5" />
                          )}
                          重新开始
                        </Button>
                      ) : null}

                      {!isActive ? (
                        isEditingTime ? (
                          <div className="flex items-center gap-1.5">
                            <Input
                              type="number"
                              min={0}
                              aria-label={`修改 ${itemTitle} 时限（秒）`}
                              value={String(editTimeVal)}
                              onChange={(e) => {
                                const value = Number(e.target.value);
                                setEditTimeVal(Number.isFinite(value) ? value : 0);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  void handleUpdateTime(item);
                                } else if (e.key === "Escape") {
                                  setEditTimeId(null);
                                }
                              }}
                              className="h-[var(--ws-control-height-sm)] w-20 px-2.5 font-mono text-xs tabular-nums"
                            />
                            <span className="text-xs text-text-tertiary">秒</span>
                            <Button
                              type="button"
                              size="sm"
                              disabled={loading !== null}
                              onClick={() => {
                                void handleUpdateTime(item);
                              }}
                            >
                              {loading === timeKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                              确定
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={loading !== null}
                              onClick={() => setEditTimeId(null)}
                            >
                              取消
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="text-text-secondary hover:text-text-base"
                            onClick={() => {
                              setEditTimeId(item.id);
                              setEditTimeVal(item.activity?.time_limit ?? 60);
                            }}
                          >
                            <Clock className="h-3.5 w-3.5" />
                            修改时限
                          </Button>
                        )
                      ) : null}

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-primary hover:bg-primary-soft hover:text-primary"
                        onClick={() => {
                          if (!item.activity_id) return;
                          void openDetail(item);
                        }}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        详情
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      <ActivityDetailDrawer
        open={!!drawerActivity}
        activity={drawerActivity}
        stats={drawerStats}
        loading={detailLoading}
        onClose={() => {
          detailReqSeqRef.current += 1;
          setDrawerActivity(null);
          setDrawerStats(null);
          setDetailLoading(false);
        }}
      />

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null);
        }}
        title="确认操作"
        description={confirmState?.message ?? ""}
        confirmText="确认执行"
        variant={confirmState?.destructive ? "destructive" : "default"}
        onConfirm={async () => {
          if (confirmState === null) return;
          const { key, fn } = confirmState;
          setConfirmState(null);
          void doAction(key, fn);
        }}
      />
    </div>
  );
};

type RightView =
  | { type: "none" }
  | { type: "form"; editingId: number | null }
  | { type: "console"; planId: number };

const ClassroomPlanPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [listRefreshing, setListRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [rightView, setRightView] = useState<RightView>({ type: "none" });
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [consolePlan, setConsolePlan] = useState<Plan | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const missingPlanNoticeRef = useRef<{ planId: number; at: number } | null>(null);
  const autoSelectedRef = useRef(false);

  // ── TanStack Query: plan list ────────────────────────────
  const queryParams = useMemo(
    () => ({ skip: (page - 1) * pageSize, limit: pageSize }),
    [page, pageSize],
  );
  const {
    data: listData,
    isLoading: listLoading,
    isFetching: listFetching,
    isError: listError,
    refetch: refetchPlans,
  } = usePlansList(queryParams);
  const plans = listData?.items ?? [];
  const total = listData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const deleteMutation = useDeletePlan();

  const applyPlanUpdate = useCallback((nextPlan: Plan) => {
    setEditingPlan((prev) => (prev?.id === nextPlan.id ? nextPlan : prev));
    setConsolePlan((prev) => (prev?.id === nextPlan.id ? nextPlan : prev));
  }, []);

  const handlePlanRequestError = useCallback((error: unknown, planId: number): boolean => {
    if (!isPlanNotFoundError(error, planId)) return false;

    setEditingPlan((prev) => (prev?.id === planId ? null : prev));
    setConsolePlan((prev) => (prev?.id === planId ? null : prev));
    setDeleteTarget((prev) => (prev === planId ? null : prev));
    setRightView((prev) => {
      if (prev.type === "form" && prev.editingId === planId) return { type: "none" };
      if (prev.type === "console" && prev.planId === planId) return { type: "none" };
      return prev;
    });
    void queryClient.invalidateQueries({ queryKey: queryKeys.classroomPlans.all });

    const now = Date.now();
    const previousNotice = missingPlanNoticeRef.current;
    if (
      previousNotice?.planId !== planId ||
      now - previousNotice.at > 2000
    ) {
      missingPlanNoticeRef.current = { planId, at: now };
      showMessage.warning(PLAN_NOT_FOUND_MESSAGE);
    }
    return true;
  }, [queryClient]);

  const loadActivities = useCallback(async () => {
    setActivityLoading(true);
    try {
      let skip = 0;
      const nextActivities: Activity[] = [];

      while (true) {
        const resp = await classroomApi.list({ skip, limit: ACTIVITY_FETCH_BATCH_SIZE });
        nextActivities.push(...resp.items);

        if (nextActivities.length >= resp.total || resp.items.length < ACTIVITY_FETCH_BATCH_SIZE) {
          break;
        }
        skip += ACTIVITY_FETCH_BATCH_SIZE;
      }

      setActivities(nextActivities);
    } finally {
      setActivityLoading(false);
    }
  }, []);

  const loadPlanDetail = useCallback(async (planId: number) => {
    const detail = await planApi.get(planId);
    applyPlanUpdate(detail);
    return detail;
  }, [applyPlanUpdate]);

  useEffect(() => {
    void loadActivities().catch((e) => {
      showMessage.error(parseErr(e, "加载活动失败"));
    });
  }, [loadActivities]);

  // 首次进入且列表有数据时自动选中进行中（或首个）计划，避免右侧空白
  useEffect(() => {
    if (autoSelectedRef.current || listLoading || rightView.type !== "none" || plans.length === 0) {
      return;
    }
    autoSelectedRef.current = true;
    const preferred = plans.find((plan) => plan.status === "active") ?? plans[0];
    setConsolePlan(preferred);
    setRightView({ type: "console", planId: preferred.id });
  }, [listLoading, plans, rightView.type]);

  useEffect(() => {
    if (rightView.type !== "form" || rightView.editingId == null) {
      return;
    }

    const planId = rightView.editingId;
    void loadPlanDetail(planId).catch((e) => {
      if (!handlePlanRequestError(e, planId)) {
        showMessage.error(parseErr(e, "加载计划详情失败"));
      }
    });
  }, [handlePlanRequestError, loadPlanDetail, rightView]);

  useEffect(() => {
    if (rightView.type !== "console") {
      return;
    }

    const planId = rightView.planId;
    void loadPlanDetail(planId).catch((e) => {
      if (!handlePlanRequestError(e, planId)) {
        showMessage.error(parseErr(e, "加载计划详情失败"));
      }
    });
  }, [handlePlanRequestError, loadPlanDetail, rightView]);

  const invalidatePlans = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.classroomPlans.all }),
    [queryClient],
  );

  const handleRefreshList = useCallback(async () => {
    setListRefreshing(true);
    try {
      await Promise.all([
        invalidatePlans(),
        loadActivities(),
      ]);

      if (rightView.type === "form" && rightView.editingId != null) {
        try {
          await loadPlanDetail(rightView.editingId);
        } catch (error) {
          if (handlePlanRequestError(error, rightView.editingId)) return;
          throw error;
        }
      }
      if (rightView.type === "console") {
        try {
          await loadPlanDetail(rightView.planId);
        } catch (error) {
          if (handlePlanRequestError(error, rightView.planId)) return;
          throw error;
        }
      }

      showMessage.success("已刷新");
    } finally {
      setListRefreshing(false);
    }
  }, [handlePlanRequestError, loadActivities, loadPlanDetail, invalidatePlans, rightView]);

  const handleRefreshPlan = useCallback(async (id: number) => {
    await loadPlanDetail(id);
  }, [loadPlanDetail]);

  const handleFormSubmit = useCallback(async (payload: PlanFormSubmitPayload) => {
    if (rightView.type !== "form") return;

    if (rightView.editingId == null) {
      const created = await planApi.create(payload.title, payload.selectedIds);
      setEditingPlan(null);
      setConsolePlan(created);
      setRightView({ type: "console", planId: created.id });
      if (page !== 1) {
        setPage(1);
      } else {
        void invalidatePlans();
      }
      showMessage.success("创建成功");
      return;
    }

    const updated = await planApi.update(rightView.editingId, payload.title, payload.selectedIds);
    applyPlanUpdate(updated);
    setEditingPlan(null);
    setConsolePlan(updated);
    setRightView({ type: "console", planId: updated.id });
    void invalidatePlans();
    showMessage.success("已更新");
  }, [applyPlanUpdate, invalidatePlans, page, rightView]);

  const handleDelete = useCallback(async (id: number) => {
    setDeleteTarget(id);
  }, []);

  const executeDelete = async () => {
    if (deleteTarget === null) return;
    const id = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteMutation.mutateAsync(id);

      setEditingPlan((prev) => (prev?.id === id ? null : prev));
      setConsolePlan((prev) => (prev?.id === id ? null : prev));
      setRightView((prev) => {
        if (prev.type === "form" && prev.editingId === id) return { type: "none" };
        if (prev.type === "console" && prev.planId === id) return { type: "none" };
        return prev;
      });

      const nextTotal = Math.max(0, total - 1);
      const nextTotalPages = Math.max(1, Math.ceil(nextTotal / pageSize));
      const nextPage = Math.min(page, nextTotalPages);

      if (nextPage !== page) {
        setPage(nextPage);
      } else {
        void invalidatePlans();
      }

      showMessage.success("已删除");
    } catch (e: unknown) {
      if (!handlePlanRequestError(e, id)) {
        showMessage.error(parseErr(e, "删除失败"));
      }
    }
  };

  const openCreate = useCallback(() => {
    setEditingPlan(null);
    setRightView({ type: "form", editingId: null });
  }, []);

  const openEdit = useCallback((plan: Plan) => {
    setEditingPlan(plan);
    setRightView({ type: "form", editingId: plan.id });
  }, []);

  const openConsole = useCallback((plan: Plan) => {
    setConsolePlan(plan);
    setRightView({ type: "console", planId: plan.id });
  }, []);

  const handleCancelForm = useCallback(() => {
    if (editingPlan) {
      setConsolePlan(editingPlan);
      setRightView({ type: "console", planId: editingPlan.id });
      setEditingPlan(null);
      return;
    }
    setRightView({ type: "none" });
  }, [editingPlan]);

  const handleStartPlan = useCallback(async (planId: number) => {
    const nextPlan = await planApi.start(planId);
    applyPlanUpdate(nextPlan);
    void invalidatePlans();
    showMessage.success("计划已启动");
  }, [applyPlanUpdate, invalidatePlans]);

  const handleNextItem = useCallback(async (planId: number) => {
    const nextPlan = await planApi.next(planId);
    applyPlanUpdate(nextPlan);
    void invalidatePlans();
    showMessage.success(nextPlan.status === "ended" ? "所有题目已完成，计划已结束" : "已推进到下一题");
  }, [applyPlanUpdate, invalidatePlans]);

  const handleEndPlan = useCallback(async (planId: number) => {
    const nextPlan = await planApi.end(planId);
    applyPlanUpdate(nextPlan);
    void invalidatePlans();
    showMessage.success("计划已结束");
  }, [applyPlanUpdate, invalidatePlans]);

  const handleResetPlan = useCallback(async (planId: number) => {
    const nextPlan = await planApi.reset(planId);
    applyPlanUpdate(nextPlan);
    void invalidatePlans();
    showMessage.success("计划已重置");
  }, [applyPlanUpdate, invalidatePlans]);

  const handleStartItem = useCallback(async (planId: number, itemId: number) => {
    const nextPlan = await planApi.startItem(planId, itemId);
    applyPlanUpdate(nextPlan);
    void invalidatePlans();
    showMessage.success("题目已开始");
  }, [applyPlanUpdate, invalidatePlans]);

  const handleEndItem = useCallback(async (planId: number, itemId: number) => {
    const nextPlan = await planApi.endItem(planId, itemId);
    applyPlanUpdate(nextPlan);
    void invalidatePlans();
    showMessage.success("题目已结束");
  }, [applyPlanUpdate, invalidatePlans]);

  const handleRestartItem = useCallback(async (planId: number, itemId: number) => {
    const nextPlan = await planApi.startItem(planId, itemId);
    applyPlanUpdate(nextPlan);
    void invalidatePlans();
    showMessage.success("题目已重新开始");
  }, [applyPlanUpdate, invalidatePlans]);

  const handleUpdateItemTime = useCallback(async (planId: number, itemId: number, timeLimit: number) => {
    const plan = await planApi.get(planId);
    const targetItem = plan.items.find((item) => item.id === itemId);
    if (!targetItem) {
      throw new Error("未找到题目");
    }

    await classroomApi.update(targetItem.activity_id, {
      time_limit: Math.max(0, Math.floor(timeLimit)),
    });

    const refreshedPlan = await planApi.get(planId);
    applyPlanUpdate(refreshedPlan);
    void invalidatePlans();
  }, [applyPlanUpdate, invalidatePlans]);

  const isPlanSelected = (id: number) =>
    (rightView.type === "console" && rightView.planId === id) ||
    (rightView.type === "form" && rightView.editingId === id);

  const formTitle = editingPlan ? `编辑计划：${editingPlan.title}` : "新建课堂计划";
  const hasRightOpen = rightView.type !== "none";

  return (
    <AdminPage scrollable={false} padding={0}>
      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface lg:flex-row"
        role="region"
        aria-label="课堂计划工作区"
      >
        <aside
          aria-label="计划列表面板"
          className={cn(
            "min-h-0 flex-col overflow-hidden bg-[image:var(--ws-chat-side-bg)] lg:flex lg:w-[22.5rem] lg:flex-none lg:border-r lg:border-[var(--ws-color-border-secondary)] xl:w-[25rem]",
            hasRightOpen ? "hidden" : "flex flex-1",
          )}
        >
          <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--ws-color-border-secondary)] px-4">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-base font-semibold text-text-base">计划列表</h2>
              {total > 0 ? (
                <span className="font-mono text-xs tabular-nums text-text-tertiary">
                  {total}
                </span>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-text-secondary hover:bg-surface hover:text-text-base"
                onClick={() => {
                  void handleRefreshList().catch((error) => {
                    showMessage.error(parseErr(error, "刷新失败"));
                  });
                }}
                disabled={listRefreshing}
                aria-label="刷新计划列表"
                title="刷新"
              >
                <RefreshCw className={cn("h-4 w-4", (listRefreshing || listFetching) && "animate-spin")} />
              </Button>
              <Button type="button" onClick={openCreate}>
                <Plus className="h-4 w-4" />
                新建
              </Button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-2.5">
            {listLoading && plans.length === 0 ? (
              <div className="space-y-2 px-1.5 py-1" role="status" aria-label="正在加载计划列表">
                {Array.from({ length: 5 }).map((_, index) => (
                  <div key={index} className="space-y-2 rounded-[var(--ws-radius-sm)] px-2.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Skeleton className="h-4 w-3/5" />
                      <Skeleton className="h-4 w-12 rounded-full" />
                    </div>
                    <Skeleton className="h-3.5 w-2/5" />
                  </div>
                ))}
              </div>
            ) : listError && plans.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2.5 px-4 py-12 text-center">
                <p className="m-0 text-sm text-text-secondary">加载计划列表失败</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="bg-surface"
                  onClick={() => {
                    void refetchPlans();
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  重试
                </Button>
              </div>
            ) : plans.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-12 text-center">
                <ListOrdered className="h-5 w-5 text-text-tertiary opacity-50" aria-hidden="true" />
                <p className="m-0 text-sm text-text-secondary">暂无计划</p>
                <p className="m-0 text-xs text-text-tertiary">点击右上角「新建」编排课堂步骤</p>
              </div>
            ) : (
              <div className="space-y-1">
                {plans.map((plan) => {
                  const selected = isPlanSelected(plan.id);
                  const isActivePlan = plan.status === "active";
                  const endedCount = plan.items.filter((it) => it.status === "ended").length;
                  const activeIndex = plan.items.findIndex((it) => it.status === "active");

                  return (
                    <div
                      key={plan.id}
                      className={cn(
                        "group relative flex items-center gap-1 rounded-[var(--ws-radius-sm)] transition-all duration-150",
                        selected
                          ? "bg-surface shadow-[shadow:var(--ws-nav-active-shadow)] before:absolute before:inset-y-2 before:left-1 before:w-[0.1875rem] before:rounded-full before:bg-[var(--ws-color-primary)]"
                          : "bg-transparent hover:bg-[var(--ws-color-hover-bg)]",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => openConsole(plan)}
                        aria-current={selected ? "true" : undefined}
                        className={cn(
                          "min-w-0 flex-1 appearance-none rounded-[var(--ws-radius-sm)] border-0 bg-transparent py-2.5 pr-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          selected ? "pl-3.5" : "pl-2.5",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "min-w-0 flex-1 truncate text-sm leading-snug",
                              selected ? "font-semibold text-primary" : "font-medium text-text-base",
                            )}
                          >
                            {plan.title}
                          </span>
                          <StatusBadge status={plan.status} />
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 text-xs text-text-tertiary">
                          <span className="font-mono tabular-nums">#{plan.id}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{plan.items.length} 题</span>
                          {isActivePlan && plan.items.length > 0 ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate font-mono tabular-nums text-primary">
                                {activeIndex >= 0
                                  ? `第 ${activeIndex + 1} 题进行中`
                                  : `已完成 ${endedCount}/${plan.items.length}`}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </button>

                      {!isActivePlan ? (
                        <div
                          className={cn(
                            "flex shrink-0 items-center gap-0.5 pr-1.5 transition-opacity",
                            selected
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100",
                          )}
                        >
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-[var(--ws-color-indigo-soft)] hover:text-[var(--ws-color-indigo)]"
                            onClick={() => openEdit(plan)}
                            aria-label={`编辑计划 ${plan.title}`}
                            title="编辑计划"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] text-text-secondary hover:bg-error-soft hover:text-destructive"
                            onClick={() => {
                              void handleDelete(plan.id);
                            }}
                            aria-label={`删除计划 ${plan.title}`}
                            title="删除计划"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {total > 0 ? (
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-footer-bg)] px-3 py-2.5 text-xs text-text-secondary">
              <div className="flex items-center gap-2">
                <span className="whitespace-nowrap text-text-tertiary">
                  共{" "}
                  <strong className="font-mono font-semibold tabular-nums text-text-secondary">
                    {total}
                  </strong>{" "}
                  条
                </span>
                <Select
                  value={String(pageSize)}
                  onValueChange={(value) => {
                    const nextSize = Number(value);
                    if (Number.isFinite(nextSize) && nextSize > 0 && nextSize !== pageSize) {
                      setPageSize(nextSize);
                      setPage(1);
                    }
                  }}
                >
                  <SelectTrigger
                    aria-label="每页条数"
                    className="h-[var(--ws-control-height-sm)] w-[5.5rem] bg-surface px-2 text-xs"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size} / 页
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="inline-flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] bg-surface text-text-secondary hover:text-primary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="上一页"
                  title="上一页"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="inline-flex h-[var(--ws-control-height-sm)] min-w-[3.25rem] items-center justify-center rounded-[var(--ws-radius-sm)] bg-surface px-2 font-mono text-xs font-medium tabular-nums text-text-base">
                  {Math.max(1, page)} / {Math.max(1, totalPages)}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)] bg-surface text-text-secondary hover:text-primary"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(Math.max(1, totalPages), p + 1))}
                  aria-label="下一页"
                  title="下一页"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ) : null}
        </aside>

        <section
          aria-label={
            rightView.type === "form"
              ? "计划编辑面板"
              : rightView.type === "console"
                ? "计划控制面板"
                : "课堂计划主画布"
          }
          className={cn(
            "min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface",
            hasRightOpen ? "flex" : "hidden lg:flex",
          )}
        >
          {rightView.type === "none" ? (
            <>
              <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--ws-color-border-secondary)] px-5">
                <span className="text-sm font-medium text-text-secondary">步骤编排与实时控制台</span>
              </div>
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[var(--ws-radius-md)] bg-primary-soft text-primary">
                  <ListOrdered className="h-6 w-6" aria-hidden="true" />
                </div>
                <h3 className="m-0 text-lg font-semibold text-text-base">选择或新建课堂计划</h3>
                <p className="mt-1.5 mb-0 max-w-sm text-sm leading-relaxed text-text-secondary">
                  从左侧列表选择一个计划进入实时推进控制台，或新建计划编排课堂互动步骤。
                </p>
                <Button type="button" className="mt-5" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  新建计划
                </Button>
              </div>
            </>
          ) : null}

          {rightView.type === "form" ? (
            <>
              <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] px-5">
                <div className="flex min-w-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="shrink-0 lg:hidden"
                    onClick={handleCancelForm}
                    aria-label="返回计划列表"
                    title="返回计划列表"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                  <h2 className="truncate text-lg font-semibold text-text-base">{formTitle}</h2>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0 text-text-tertiary hover:text-text-base"
                  onClick={handleCancelForm}
                  aria-label="关闭编辑面板"
                  title="收起"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <PlanFormPanel
                key={editingPlan ? `edit-${editingPlan.id}` : "new"}
                editing={editingPlan}
                activities={activities}
                loadingActivities={activityLoading}
                onCancel={handleCancelForm}
                onSubmit={handleFormSubmit}
                onRequestError={handlePlanRequestError}
              />
            </>
          ) : null}

          {rightView.type === "console" && consolePlan ? (
            <PlanConsolePanel
              plan={consolePlan}
              onBack={() => setRightView({ type: "none" })}
              onCollapse={() => setRightView({ type: "none" })}
              onEditPlan={openEdit}
              onDeletePlan={(id) => {
                void handleDelete(id);
              }}
              onRefresh={handleRefreshPlan}
              onStartPlan={handleStartPlan}
              onNextItem={handleNextItem}
              onEndPlan={handleEndPlan}
              onResetPlan={handleResetPlan}
              onStartItem={handleStartItem}
              onEndItem={handleEndItem}
              onRestartItem={handleRestartItem}
              onUpdateItemTime={handleUpdateItemTime}
              onRequestError={handlePlanRequestError}
            />
          ) : null}
        </section>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="确认删除"
        description="确认删除该计划？"
        confirmText="删除"
        variant="destructive"
        onConfirm={executeDelete}
      />
    </AdminPage>
  );
};

export default ClassroomPlanPage;
