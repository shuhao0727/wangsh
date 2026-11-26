/**
 * 任务分析结果页 — 路由分发 wrapper
 * 根据 view / type 参数渲染 HotAnalysisResultPage 或 ChainAnalysisResultPage
 */
import React, { Suspense } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import TaskAnalysisStateShell from "./results/TaskAnalysisStateShell";

const HotAnalysis = React.lazy(() => import("./results/HotAnalysisResultPage"));
const ChainAnalysis = React.lazy(() => import("./results/ChainAnalysisResultPage"));

const TaskAnalysisResultPage: React.FC = () => {
  const { analysisId } = useParams<{ analysisId?: string }>();
  const [searchParams] = useSearchParams();
  const view = (searchParams.get("view") || "timeline") as "timeline" | "beam" | "wordcloud";
  const typeParam = searchParams.get("type");
  const isBeamView = typeParam === "chains" || (typeParam !== "hot" && view === "beam");
  const headerTitle = isBeamView ? "学生问题链分析" : "热点问题分析";

  const id = /^\d+$/.test(analysisId ?? "") ? Number(analysisId) : 0;
  const validId = Number.isSafeInteger(id) && id > 0;

  if (!validId) {
    return (
      <TaskAnalysisStateShell
        mode="error"
        headerTitle={headerTitle}
        title="记录不存在"
        description="分析记录编号无效，请返回任务分析列表重新打开。"
      />
    );
  }

  return (
    <Suspense fallback={<TaskAnalysisStateShell mode="loading" headerTitle={headerTitle} />}>
      {isBeamView ? <ChainAnalysis /> : <HotAnalysis />}
    </Suspense>
  );
};

export default TaskAnalysisResultPage;
