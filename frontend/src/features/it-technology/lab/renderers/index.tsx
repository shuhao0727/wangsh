import React from "react";
import type { LabVisualView } from "../types";
import { ScatterBoundaryCanvas } from "./ScatterBoundaryCanvas";
import { CurveEvolutionChart } from "./CurveEvolutionChart";
import { MetricsConfusionView } from "./MetricsConfusionView";
import { BarBreakdownView } from "./BarBreakdownView";
import { HeatmapTreeView } from "./HeatmapTreeView";
import { MazeGridView } from "./MazeGridView";
import { PixelImageView } from "./PixelImageView";
import { AgentTimelineView } from "./AgentTimelineView";

export const LabRendererView: React.FC<{ view: LabVisualView }> = ({ view }) => {
  switch (view.kind) {
    case "scatter-boundary":
      return <ScatterBoundaryCanvas view={view} />;
    case "curve-evolution":
      return <CurveEvolutionChart view={view} />;
    case "metrics-confusion":
      return <MetricsConfusionView view={view} />;
    case "bar-breakdown":
      return <BarBreakdownView view={view} />;
    case "heatmap-tree":
      return <HeatmapTreeView view={view} />;
    case "maze-grid":
      return <MazeGridView view={view} />;
    case "pixel-image":
      return <PixelImageView view={view} />;
    case "agent-timeline":
      return <AgentTimelineView view={view} />;
    default:
      return null;
  }
};
