import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

export type ClassroomDockPanelId = "discussion" | "assessment" | "classroom";

export interface ClassroomDockContextValue {
  activePanel: ClassroomDockPanelId | null;
  lockedByPanel: ClassroomDockPanelId | null;
  wide: boolean;
  dockHost: HTMLDivElement | null;
  openPanel: (id: ClassroomDockPanelId) => void;
  closePanel: (id?: ClassroomDockPanelId) => void;
  toggleWide: () => void;
  setLocked: (id: ClassroomDockPanelId, locked: boolean) => void;
  setDockHost: (el: HTMLDivElement | null) => void;
}

export const ClassroomDockContext = createContext<ClassroomDockContextValue | null>(null);

export function useClassroomDock() {
  return useContext(ClassroomDockContext);
}

/**
 * 统一管理三个课堂面板（小组讨论 / 课堂互动 / 自我评价）的开关与互斥。
 * 在 ClassroomDockProvider 内自动接入右侧统一侧栏；独立渲染（如单测）时降级为本地状态。
 */
export function useClassroomDockPanel(
  panelId: ClassroomDockPanelId,
  options?: { locked?: boolean },
) {
  const dock = useClassroomDock();
  const [localOpen, setLocalOpen] = useState(false);
  const locked = Boolean(options?.locked);
  const open = dock ? dock.activePanel === panelId : localOpen;
  const setDockLocked = dock?.setLocked;

  useEffect(() => {
    if (!setDockLocked) return;
    setDockLocked(panelId, open && locked);
    return () => {
      setDockLocked(panelId, false);
    };
  }, [setDockLocked, panelId, open, locked]);

  const setOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      if (dock) {
        const resolved = typeof next === "function" ? next(dock.activePanel === panelId) : next;
        if (resolved) dock.openPanel(panelId);
        else dock.closePanel(panelId);
        return;
      }
      setLocalOpen(next);
    },
    [dock, panelId],
  );

  const openPanel = useCallback(() => {
    if (dock) {
      dock.openPanel(panelId);
    } else {
      setLocalOpen(true);
    }
  }, [dock, panelId]);

  const closePanel = useCallback(() => {
    if (dock) {
      dock.closePanel(panelId);
    } else {
      setLocalOpen(false);
    }
  }, [dock, panelId]);

  return { open, setOpen, openPanel, closePanel, dock };
}
