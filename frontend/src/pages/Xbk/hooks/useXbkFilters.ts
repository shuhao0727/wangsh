import { useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import {
  getCurrentAcademicYear,
  getCurrentTerm,
  normalizeAcademicYear,
} from "../academicYear";
import { isXbkGrade, type XbkGrade } from "../grades";
import type { XbkFilterState, XbkTab } from "../types";
import type { XbkStudentStatus } from "@/services/xbk";

const VALID_TABS = new Set<XbkTab>([
  "course_results",
  "students",
  "courses",
  "unselected",
  "suspended",
  "analytics",
]);

function parseTab(raw: string | null): XbkTab {
  if (raw === "selections") return "course_results";
  if (raw && VALID_TABS.has(raw as XbkTab)) return raw as XbkTab;
  return "course_results";
}

function parseStatus(raw: string | null): XbkStudentStatus | undefined {
  if (raw === "active" || raw === "suspended" || raw === "exempt") return raw;
  return undefined;
}

function parseSelectionStatus(
  raw: string | null,
): XbkFilterState["selection_status"] {
  if (raw === "selected" || raw === "unselected" || raw === "suspended") {
    return raw;
  }
  return undefined;
}

function readFiltersFromParams(params: URLSearchParams): XbkFilterState {
  const defaultYear = getCurrentAcademicYear();
  const defaultTerm = getCurrentTerm();
  const rawYear = params.get("year");
  const rawTerm = params.get("term");
  const rawGrade = params.get("grade");
  const rawClass = params.get("class_name");
  const rawSearch = params.get("q");

  const year =
    rawYear === "all"
      ? undefined
      : rawYear
        ? normalizeAcademicYear(rawYear) ?? defaultYear
        : defaultYear;
  const term =
    rawTerm === "all"
      ? undefined
      : rawTerm?.trim()
        ? rawTerm.trim()
        : defaultTerm;
  const grade: XbkGrade | undefined =
    rawGrade && isXbkGrade(rawGrade) ? rawGrade : undefined;

  return {
    year,
    term,
    grade,
    class_name: rawClass?.trim() || undefined,
    search_text: rawSearch || undefined,
    status: parseStatus(params.get("status")),
    course_code: params.get("course_code")?.trim() || undefined,
    selection_status: parseSelectionStatus(params.get("selection_status")),
  };
}

function writeFiltersToParams(
  nextParams: URLSearchParams,
  next: XbkFilterState,
): void {
  nextParams.set("year", next.year ? next.year : "all");
  nextParams.set("term", next.term ? next.term : "all");

  const optional: Array<[string, string | undefined]> = [
    ["grade", next.grade],
    ["class_name", next.class_name],
    ["q", next.search_text || undefined],
    ["status", next.status],
    ["course_code", next.course_code],
    ["selection_status", next.selection_status],
  ];
  for (const [key, val] of optional) {
    if (val) nextParams.set(key, val);
    else nextParams.delete(key);
  }
}

export const useXbkFilters = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const serialized = searchParams.toString();
  const latestParamsRef = useRef<URLSearchParams>(new URLSearchParams(serialized));
  latestParamsRef.current = new URLSearchParams(serialized);

  const activeTab = useMemo(
    () => parseTab(new URLSearchParams(serialized).get("tab")),
    [serialized],
  );

  const filters = useMemo(
    () => readFiltersFromParams(new URLSearchParams(serialized)),
    [serialized],
  );

  const setActiveTab = useCallback(
    (tab: XbkTab) => {
      const next = new URLSearchParams(latestParamsRef.current);
      if (tab === "course_results") {
        next.delete("tab");
      } else {
        next.set("tab", tab);
      }
      latestParamsRef.current = next;
      setSearchParams(next, { replace: false });
    },
    [setSearchParams],
  );

  const setFilters = useCallback(
    (
      updater:
        | XbkFilterState
        | ((prev: XbkFilterState) => XbkFilterState),
    ) => {
      const current = readFiltersFromParams(latestParamsRef.current);
      const candidate =
        typeof updater === "function" ? updater(current) : updater;
      const periodOrGradeChanged =
        candidate.year !== current.year ||
        candidate.term !== current.term ||
        candidate.grade !== current.grade;
      const classExplicitlyChanged =
        candidate.class_name !== current.class_name;
      const normalized: XbkFilterState = {
        ...candidate,
        class_name:
          periodOrGradeChanged && !classExplicitlyChanged
            ? undefined
            : candidate.class_name,
      };
      const next = new URLSearchParams(latestParamsRef.current);
      writeFiltersToParams(next, normalized);
      latestParamsRef.current = next;
      setSearchParams(next, { replace: true });
    },
    [setSearchParams],
  );

  const updateFilter = useCallback(
    <K extends keyof XbkFilterState>(key: K, value: XbkFilterState[K]) => {
      setFilters((prev) => ({ ...prev, [key]: value }));
    },
    [setFilters],
  );

  const resetFilters = useCallback(() => {
    setFilters({
      year: getCurrentAcademicYear(),
      term: getCurrentTerm(),
    });
  }, [setFilters]);

  return {
    activeTab,
    setActiveTab,
    filters,
    setFilters,
    updateFilter,
    resetFilters,
  };
};
