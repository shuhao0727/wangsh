import type { LayoutPreset, VisualizerTab } from "../types";

const LAST_EXAMPLE_KEY = "ws_pythonlab_last_example_v2";
const DRAFTS_KEY = "ws_pythonlab_drafts_v2";
const PREFS_KEY = "ws_pythonlab_prefs_v3";
const CUSTOM_SCRATCH_ID = "__scratch__";

export type PythonLabPrefs = {
  fontSize: number;
  layoutPreset: LayoutPreset;
  visualizerTab: VisualizerTab;
};

const DEFAULT_PREFS: PythonLabPrefs = {
  fontSize: 14,
  layoutPreset: "teaching",
  visualizerTab: "flowchart",
};

export const SCRATCH_EXAMPLE_ID = CUSTOM_SCRATCH_ID;

export function loadLastExampleId(): string | null {
  try {
    return localStorage.getItem(LAST_EXAMPLE_KEY);
  } catch {
    return null;
  }
}

export function saveLastExampleId(id: string): void {
  try {
    localStorage.setItem(LAST_EXAMPLE_KEY, id);
  } catch {
    // ignore storage quota errors
  }
}

type DraftMap = Record<string, { code: string; stdin?: string }>;

function readDraftMap(): DraftMap {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as DraftMap) : {};
  } catch {
    return {};
  }
}

export function loadExampleDraft(id: string): { code: string; stdin?: string } | null {
  const map = readDraftMap();
  const entry = map[id];
  if (!entry || typeof entry.code !== "string") return null;
  return entry;
}

export function saveExampleDraft(id: string, code: string, stdin?: string): void {
  try {
    const map = readDraftMap();
    map[id] = { code, stdin };
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function clearExampleDraft(id: string): void {
  try {
    const map = readDraftMap();
    delete map[id];
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function loadPythonLabPrefs(): PythonLabPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PythonLabPrefs>;
    const fontSize =
      typeof parsed.fontSize === "number" && Number.isFinite(parsed.fontSize)
        ? Math.min(24, Math.max(12, Math.round(parsed.fontSize)))
        : DEFAULT_PREFS.fontSize;
    const layoutPreset: LayoutPreset =
      parsed.layoutPreset === "projector" || parsed.layoutPreset === "coding"
        ? parsed.layoutPreset
        : "teaching";
    const visualizerTab: VisualizerTab =
      parsed.visualizerTab === "memory" || parsed.visualizerTab === "split"
        ? parsed.visualizerTab
        : "flowchart";
    return { fontSize, layoutPreset, visualizerTab };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePythonLabPrefs(prefs: PythonLabPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}
