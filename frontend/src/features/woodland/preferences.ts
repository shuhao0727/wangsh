import { useCallback, useEffect, useState } from "react";

/**
 * 全站林间彩蛋、自然音效与教室大屏投影模式共享偏好（本地持久 + 跨组件同步）
 * 老师在顶栏、安静树、随机点名或游戏页调整开关后，全站一致生效。
 */
export interface WoodlandPreferences {
  soundEnabled: boolean;
  animalsEnabled: boolean;
  projectionMode: boolean;
}

export type DaylightPhase = "morning" | "afternoon" | "evening";

const PREF_STORAGE_KEY = "ws_woodland_preferences_v1";
const PREF_EVENT = "ws:woodland-preferences-change";

const DEFAULT_PREFERENCES: WoodlandPreferences = {
  soundEnabled: true,
  animalsEnabled: true,
  projectionMode: false,
};

export function getDaylightPhase(hour = new Date().getHours()): DaylightPhase {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
}

export function syncWoodlandDocumentAttributes(prefs?: WoodlandPreferences): void {
  if (typeof document === "undefined") return;
  const resolved = prefs ?? readWoodlandPreferences();
  document.documentElement.dataset.wsDaylight = getDaylightPhase();
  document.documentElement.dataset.wsProjection = resolved.projectionMode ? "on" : "off";
}

export function readWoodlandPreferences(): WoodlandPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(PREF_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<WoodlandPreferences>;
    return {
      soundEnabled: typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : true,
      animalsEnabled: typeof parsed.animalsEnabled === "boolean" ? parsed.animalsEnabled : true,
      projectionMode: typeof parsed.projectionMode === "boolean" ? parsed.projectionMode : false,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function writeWoodlandPreferences(patch: Partial<WoodlandPreferences>): WoodlandPreferences {
  const next: WoodlandPreferences = { ...readWoodlandPreferences(), ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PREF_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota / private mode
    }
    syncWoodlandDocumentAttributes(next);
    window.dispatchEvent(new CustomEvent<WoodlandPreferences>(PREF_EVENT, { detail: next }));
  }
  return next;
}

export function useWoodlandPreferences() {
  const [prefs, setPrefs] = useState<WoodlandPreferences>(() => readWoodlandPreferences());

  useEffect(() => {
    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<WoodlandPreferences>).detail;
      if (detail) setPrefs(detail);
      else setPrefs(readWoodlandPreferences());
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === PREF_STORAGE_KEY) {
        const next = readWoodlandPreferences();
        syncWoodlandDocumentAttributes(next);
        setPrefs(next);
      }
    };
    window.addEventListener(PREF_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PREF_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setSoundEnabled = useCallback((value: boolean) => {
    setPrefs(writeWoodlandPreferences({ soundEnabled: value }));
  }, []);

  const setAnimalsEnabled = useCallback((value: boolean) => {
    setPrefs(writeWoodlandPreferences({ animalsEnabled: value }));
  }, []);

  const setProjectionMode = useCallback((value: boolean) => {
    setPrefs(writeWoodlandPreferences({ projectionMode: value }));
  }, []);

  const toggleSound = useCallback(() => {
    const cur = readWoodlandPreferences();
    setPrefs(writeWoodlandPreferences({ soundEnabled: !cur.soundEnabled }));
  }, []);

  const toggleAnimals = useCallback(() => {
    const cur = readWoodlandPreferences();
    setPrefs(writeWoodlandPreferences({ animalsEnabled: !cur.animalsEnabled }));
  }, []);

  const toggleProjectionMode = useCallback(() => {
    const cur = readWoodlandPreferences();
    setPrefs(writeWoodlandPreferences({ projectionMode: !cur.projectionMode }));
  }, []);

  return {
    ...prefs,
    setSoundEnabled,
    setAnimalsEnabled,
    setProjectionMode,
    toggleSound,
    toggleAnimals,
    toggleProjectionMode,
    toggleProjection: toggleProjectionMode,
  };
}
