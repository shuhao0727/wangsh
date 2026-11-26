/**
 * 智能体数据页面
 * 布局：内联统计概览 → 下划线页签栏 → 筛选与全高表格工作区（分页固定底部）
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import StatisticsCards from "./components/StatisticsCards";
import UsageRecordPanel from "./components/UsageRecordPanel";
import TaskAnalysisListPanel from "./components/TaskAnalysisListPanel";

import type { StatisticsData, SearchFilterParams } from "@services/znt/types";
import { agentDataApi } from "@services/agents";
import { AdminPage } from "@components/Admin";
import { BarChart3, MessageSquareText, GitFork } from "lucide-react";

type TabKey = "usage" | "hot" | "chains";

const normalizeTab = (tab: string | null): TabKey => {
  if (tab === "analysis") return "hot";
  if (tab === "task") return "chains";
  if (tab === "usage" || tab === "hot" || tab === "chains") return tab;
  return "usage";
};

const AdminAgentData: React.FC = () => {
  const [urlSearchParams, setUrlSearchParams] = useSearchParams();
  const [activeTabKey, setActiveTabKey] = useState<TabKey>(normalizeTab(urlSearchParams.get("tab")));
  const [statistics, setStatistics] = useState<StatisticsData>({
    total_usage: 0, active_students: 0, active_agents: 0,
    avg_response_time: 0, today_usage: 0, week_usage: 0, month_usage: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);
  const filterRef = useRef<SearchFilterParams>({});

  const loadStatistics = useCallback(async (filters?: SearchFilterParams) => {
    setStatsLoading(true);
    try {
      const params = filters || filterRef.current;
      const res = await agentDataApi.getStatistics(params);
      if (res.success) setStatistics(res.data);
    } catch {
      /* ignore */
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => { void loadStatistics(); }, [loadStatistics]);

  const handleFilterChange = useCallback((params: SearchFilterParams) => {
    filterRef.current = params;
    void loadStatistics(params);
  }, [loadStatistics]);

  useEffect(() => {
    const next = normalizeTab(urlSearchParams.get("tab"));
    if (next !== activeTabKey) setActiveTabKey(next);
  }, [urlSearchParams, activeTabKey]);

  const handleTabChange = (key: string) => {
    const next = normalizeTab(key);
    setActiveTabKey(next);
    const nextParams = new URLSearchParams(urlSearchParams);
    nextParams.set("tab", next);
    setUrlSearchParams(nextParams, { replace: true });
  };

  return (
    <AdminPage scrollable={false}>
      <section
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
        aria-label="智能体数据工作区"
      >
        <StatisticsCards
          data={statistics}
          loading={statsLoading}
          className="!mb-2.5 !pb-2.5"
        />

        <Tabs
          value={activeTabKey}
          onValueChange={handleTabChange}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="mb-3 flex flex-none items-center border-b border-[var(--ws-color-border-secondary)]">
            <TabsList className="-mb-px h-[var(--ws-control-height)] gap-6 !border-b-0">
              <TabsTrigger
                value="usage"
                className="gap-1.5 px-0.5 text-sm hover:text-text-base"
              >
                <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                使用记录
              </TabsTrigger>
              <TabsTrigger
                value="hot"
                className="gap-1.5 px-0.5 text-sm hover:text-text-base"
              >
                <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                热点问题
              </TabsTrigger>
              <TabsTrigger
                value="chains"
                className="gap-1.5 px-0.5 text-sm hover:text-text-base"
              >
                <GitFork className="h-3.5 w-3.5" aria-hidden="true" />
                学生问题链
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent
            value="usage"
            forceMount
            className="mt-0 min-h-0 flex-1 flex-col focus-visible:ring-0 data-[state=active]:flex data-[state=inactive]:hidden"
          >
            <UsageRecordPanel onFilterChange={handleFilterChange} />
          </TabsContent>
          <TabsContent
            value="hot"
            forceMount
            className="mt-0 min-h-0 flex-1 flex-col focus-visible:ring-0 data-[state=active]:flex data-[state=inactive]:hidden"
          >
            <TaskAnalysisListPanel analysisType="hot" detailView="timeline" />
          </TabsContent>
          <TabsContent
            value="chains"
            forceMount
            className="mt-0 min-h-0 flex-1 flex-col focus-visible:ring-0 data-[state=active]:flex data-[state=inactive]:hidden"
          >
            <TaskAnalysisListPanel analysisType="chains" detailView="beam" />
          </TabsContent>
        </Tabs>
      </section>
    </AdminPage>
  );
};

export default AdminAgentData;
