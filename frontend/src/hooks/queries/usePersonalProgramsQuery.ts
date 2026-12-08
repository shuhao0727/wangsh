import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PERSONAL_PROGRAMS,
  readAllPersonalProgramConfigs,
  savePersonalProgramConfig,
  type PersonalProgramDefinition,
  type ProgramConfigSnapshot,
  type ProgramFlagStatus,
} from "@/features/personal-programs/registry";
import { featureFlagsApi } from "@/services/system/featureFlags";
import type { XbkPublicMode } from "@/services/xbk/publicConfig";
import { queryKeys } from "./queryKeys";

export function usePersonalProgramsStatuses() {
  const query = useQuery({
    queryKey: queryKeys.personalPrograms.configs(),
    queryFn: () => readAllPersonalProgramConfigs(),
    retry: false,
    staleTime: 0,
  });

  const configs = useMemo(() => query.data ?? {}, [query.data]);
  const statuses = useMemo<Record<string, ProgramFlagStatus>>(() => {
    const map: Record<string, ProgramFlagStatus> = {};
    for (const program of PERSONAL_PROGRAMS) {
      if (configs[program.id]) {
        map[program.id] = configs[program.id].status;
      }
    }
    return map;
  }, [configs]);

  const publicModes = useMemo<Record<string, XbkPublicMode | undefined>>(() => {
    const map: Record<string, XbkPublicMode | undefined> = {};
    for (const program of PERSONAL_PROGRAMS) {
      if (configs[program.id]?.publicMode) {
        map[program.id] = configs[program.id].publicMode;
      }
    }
    return map;
  }, [configs]);

  const totalCount = PERSONAL_PROGRAMS.length;
  const enabledCount = PERSONAL_PROGRAMS.filter(
    (program) => statuses[program.id] === "enabled",
  ).length;
  const disabledCount = PERSONAL_PROGRAMS.filter(
    (program) => statuses[program.id] === "disabled",
  ).length;
  const errorCount = query.isError
    ? totalCount
    : PERSONAL_PROGRAMS.filter((program) => statuses[program.id] === "error").length;
  const allFailed =
    query.isError || (Boolean(query.data) && totalCount > 0 && errorCount === totalCount);
  const partialFailed = !allFailed && errorCount > 0;

  return {
    ...query,
    configs,
    statuses,
    publicModes,
    totalCount,
    enabledCount,
    disabledCount,
    errorCount,
    allFailed,
    partialFailed,
  };
}

export function usePersonalProgramsNavStatus() {
  const query = useQuery({
    queryKey: queryKeys.personalPrograms.navStatus(),
    queryFn: async () => {
      try {
        const res = await featureFlagsApi.getPublic("personal_programs_nav_enabled");
        return res?.value?.enabled !== false;
      } catch {
        return true;
      }
    },
    retry: false,
    staleTime: 0,
  });

  return {
    ...query,
    navHidden: query.data === false,
  };
}

export function useTogglePersonalProgram() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: queryKeys.personalPrograms.all,
    mutationFn: ({
      program,
      enabled,
      publicMode,
    }: {
      program: PersonalProgramDefinition;
      enabled: boolean;
      publicMode?: XbkPublicMode;
    }) => savePersonalProgramConfig(program, { enabled, publicMode }),
    onMutate: async ({ program, enabled, publicMode }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.personalPrograms.configs() });
      const previousAll = queryClient.getQueryData<Record<string, ProgramConfigSnapshot>>(
        queryKeys.personalPrograms.configs(),
      );
      const previousEntry = previousAll?.[program.id];
      queryClient.setQueryData<Record<string, ProgramConfigSnapshot>>(
        queryKeys.personalPrograms.configs(),
        (old) => ({
          ...(old ?? {}),
          [program.id]: {
            status: enabled ? "enabled" : "disabled",
            publicMode: publicMode ?? old?.[program.id]?.publicMode,
          },
        }),
      );
      return { programId: program.id, previousEntry };
    },
    onError: (_err, _variables, context) => {
      if (!context) return;
      queryClient.setQueryData<Record<string, ProgramConfigSnapshot>>(
        queryKeys.personalPrograms.configs(),
        (old) => {
          const next = { ...(old ?? {}) };
          if (context.previousEntry !== undefined) {
            next[context.programId] = context.previousEntry;
          } else {
            delete next[context.programId];
          }
          return next;
        },
      );
    },
    onSuccess: (confirmed, { program }) => {
      queryClient.setQueryData<Record<string, ProgramConfigSnapshot>>(
        queryKeys.personalPrograms.configs(),
        (old) => ({
          ...(old ?? {}),
          [program.id]: {
            status: confirmed.enabled ? "enabled" : "disabled",
            publicMode: confirmed.publicMode ?? old?.[program.id]?.publicMode,
          },
        }),
      );
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: queryKeys.personalPrograms.all }) <= 1) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.personalPrograms.configs() });
        void queryClient.invalidateQueries({ queryKey: queryKeys.xbk.publicConfig() });
      }
    },
  });
}
