export type LabTone = "success" | "warning" | "error" | "info" | "neutral";

export interface LabMetric {
  key: string;
  label: string;
  value: number | null;
  formatted: string;
  unit?: string;
  /** true 表示数值越大越好，false 表示越小越好（如 Loss/MAE），undefined 表示中性指标 */
  higherIsBetter?: boolean;
  hint?: string;
}

export interface LabRunPayload {
  headline?: string;
  summary?: string;
  insight?: string;
  statusTone?: LabTone;
  metrics: LabMetric[];
  views: Record<string, unknown>[];
}

export interface LabRunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  error?: string;
  durationMs: number;
  payload: LabRunPayload | null;
}
