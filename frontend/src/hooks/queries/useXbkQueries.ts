import { useCallback } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  xbkDataApi,
  xbkPublicConfigApi,
  type XbkCourseResultRow,
  type XbkCourseRow,
  type XbkStudentRow,
} from "@services";
import type { XbkFilterState, XbkTab } from "@/pages/Xbk/types";
import { queryKeys } from "./queryKeys";

export function useXbkPublicConfig() {
  return useQuery({
    queryKey: queryKeys.xbk.publicConfig(),
    queryFn: () => xbkPublicConfigApi.get(),
    retry: false,
    staleTime: 0,
  });
}

export function useXbkMeta(filters: XbkFilterState, enabled: boolean) {
  const params = {
    scope: "filter" as const,
    year: filters.year?.trim() || undefined,
    term: filters.term,
    grade: filters.grade,
  };
  return useQuery({
    queryKey: queryKeys.xbk.meta(params),
    queryFn: () => xbkDataApi.getMeta(params),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useXbkSummary(filters: XbkFilterState, enabled: boolean) {
  const params = {
    year: filters.year,
    term: filters.term,
    grade: filters.grade,
    class_name: filters.class_name,
  };
  return useQuery({
    queryKey: queryKeys.xbk.summary(params),
    queryFn: () => xbkDataApi.getSummary(params),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export interface XbkListQueryResult {
  total: number;
  items: Array<XbkCourseResultRow | XbkStudentRow | XbkCourseRow>;
}

export function useXbkListData(
  tab: XbkTab,
  filters: XbkFilterState,
  page: number,
  size: number,
  enabled: boolean,
) {
  const params = {
    year: filters.year,
    term: filters.term,
    grade: filters.grade,
    class_name: filters.class_name,
    search_text: filters.search_text,
    ...(tab === "students" && filters.status ? { status: filters.status } : {}),
    ...(tab === "course_results" && filters.course_code
      ? { course_code: filters.course_code }
      : {}),
    ...(tab === "course_results" && filters.selection_status
      ? { selection_status: filters.selection_status }
      : {}),
    page,
    size,
  };

  return useQuery<XbkListQueryResult>({
    queryKey: queryKeys.xbk.list(tab, params),
    enabled: enabled && tab !== "analytics",
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[2] === tab ? previousData : undefined,
    retry: false,
    queryFn: async () => {
      if (tab === "course_results") {
        return xbkDataApi.listCourseResults({
          year: params.year,
          term: params.term,
          grade: params.grade,
          class_name: params.class_name,
          course_code: params.course_code,
          selection_status: params.selection_status,
          search_text: params.search_text,
          page,
          size,
        });
      }
      if (tab === "students") {
        return xbkDataApi.listStudents({
          year: params.year,
          term: params.term,
          grade: params.grade,
          class_name: params.class_name,
          status: params.status,
          search_text: params.search_text,
          page,
          size,
        });
      }
      if (tab === "courses") {
        return xbkDataApi.listCourses({
          year: params.year,
          term: params.term,
          grade: params.grade,
          search_text: params.search_text,
          page,
          size,
        });
      }
      if (tab === "unselected") {
        const res = await xbkDataApi.getStudentsWithEmptySelection({
          year: params.year,
          term: params.term,
          grade: params.grade,
          class_name: params.class_name,
          search_text: params.search_text,
          page,
          size,
        });
        const items = res.items || [];
        return {
          total: typeof res.total === "number" ? res.total : items.length,
          items,
        };
      }
      const res = await xbkDataApi.getStudentsWithoutSelection({
        year: params.year,
        term: params.term,
        grade: params.grade,
        class_name: params.class_name,
        search_text: params.search_text,
        page,
        size,
      });
      const items = res.items || [];
      return {
        total: typeof res.total === "number" ? res.total : items.length,
        items,
      };
    },
  });
}

export function useXbkCourseStats(filters: XbkFilterState, enabled: boolean) {
  const params = {
    year: filters.year,
    term: filters.term,
    grade: filters.grade,
    class_name: filters.class_name,
  };
  return useQuery({
    queryKey: queryKeys.xbk.courseStats(params),
    queryFn: () => xbkDataApi.getCourseStats(params),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useXbkClassStats(filters: XbkFilterState, enabled: boolean) {
  const params = {
    year: filters.year,
    term: filters.term,
    grade: filters.grade,
    class_name: filters.class_name,
  };
  return useQuery({
    queryKey: queryKeys.xbk.classStats(params),
    queryFn: () => xbkDataApi.getClassStats(params),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useXbkCapacityMatrix(filters: XbkFilterState, enabled: boolean) {
  const params = {
    year: filters.year,
    term: filters.term,
    grade: filters.grade,
    class_name: filters.class_name,
  };
  return useQuery({
    queryKey: queryKeys.xbk.capacityMatrix(params),
    queryFn: () => xbkDataApi.getCapacityMatrix(params),
    enabled,
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useInvalidateXbk() {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.xbk.all }),
    [queryClient],
  );
}
