import { useCallback, useEffect, useRef } from "react";
import { config } from "@services";
import useAuth from "@hooks/useAuth";
import { ADMIN_ROLES, canAccessRoles } from "@/components/Auth/roleAccess";
import { useEventSource } from "./useEventSource";

export function useAdminSSE(
  eventType: string,
  onEvent: () => void,
  enabled = true,
) {
  const { isAuthenticated, user } = useAuth();
  const maySubscribe =
    enabled && isAuthenticated && canAccessRoles(user?.role_code, ADMIN_ROLES);
  const onEventRef = useRef(onEvent);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [eventType, maySubscribe]);

  const handleMessage = useCallback(
    (payload: { type?: string }) => {
      if (payload?.type === "connected") return;
      if (payload?.type === eventType) {
        // 300ms debounce: 快速连续事件只触发一次回调
        if (debounceTimerRef.current !== null) {
          clearTimeout(debounceTimerRef.current);
        }
        debounceTimerRef.current = setTimeout(() => {
          onEventRef.current();
        }, 300);
      }
    },
    [eventType],
  );

  useEventSource<{ type?: string }>({
    url: maySubscribe ? `${config.apiUrl}/admin/stream` : null,
    enabled: maySubscribe,
    withCredentials: true,
    onMessage: handleMessage,
  });
}
