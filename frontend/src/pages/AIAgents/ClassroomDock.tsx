import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import ReactDOM from "react-dom";
import { ChevronLeft, Maximize2, Minimize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { readStorageJson, writeStorageJson } from "@/utils/safeStorage";
import {
  ClassroomDockContext,
  useClassroomDock,
  type ClassroomDockContextValue,
  type ClassroomDockPanelId,
} from "./ClassroomDockContext";

const DOCK_WIDE_KEY = "ws_classroom_dock_wide";

export const ClassroomDockProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activePanel, setActivePanel] = useState<ClassroomDockPanelId | null>(null);
  const [lockedByPanel, setLockedByPanel] = useState<ClassroomDockPanelId | null>(null);
  const [dockHost, setDockHost] = useState<HTMLDivElement | null>(null);
  const [wide, setWide] = useState<boolean>(() => readStorageJson<boolean>(DOCK_WIDE_KEY, false));

  const openPanel = useCallback(
    (id: ClassroomDockPanelId) => {
      if (lockedByPanel && lockedByPanel !== id) return;
      setActivePanel(id);
    },
    [lockedByPanel],
  );

  const closePanel = useCallback(
    (id?: ClassroomDockPanelId) => {
      if (lockedByPanel && (!id || lockedByPanel === id)) return;
      setActivePanel((current) => (!id || current === id ? null : current));
    },
    [lockedByPanel],
  );

  const toggleWide = useCallback(() => {
    setWide((prev) => {
      const next = !prev;
      writeStorageJson(DOCK_WIDE_KEY, next);
      return next;
    });
  }, []);

  const setLocked = useCallback((id: ClassroomDockPanelId, locked: boolean) => {
    setLockedByPanel((current) => {
      if (locked) return id;
      return current === id ? null : current;
    });
  }, []);

  useEffect(() => {
    if (!activePanel || lockedByPanel) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      setActivePanel(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activePanel, lockedByPanel]);

  const value = useMemo<ClassroomDockContextValue>(
    () => ({
      activePanel,
      lockedByPanel,
      wide,
      dockHost,
      openPanel,
      closePanel,
      toggleWide,
      setLocked,
      setDockHost,
    }),
    [activePanel, lockedByPanel, wide, dockHost, openPanel, closePanel, toggleWide, setLocked],
  );

  return <ClassroomDockContext.Provider value={value}>{children}</ClassroomDockContext.Provider>;
};

/**
 * 放置在 AIAgents 壳层右侧的统一课堂任务侧栏宿主。
 * 不覆盖主对话区域，仅在任意课堂面板激活且未处于专注答题全屏遮罩时展开。
 */
export const ClassroomDockRail: React.FC = () => {
  const dock = useClassroomDock();
  if (!dock) return null;
  const visible = dock.activePanel !== null && dock.lockedByPanel !== "assessment";

  return (
    <aside
      ref={dock.setDockHost}
      aria-label="课堂任务侧栏"
      aria-hidden={!visible}
      className={cn(
        "flex h-full shrink-0 flex-col overflow-hidden border-l border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] transition-[width] duration-200",
        visible ? (dock.wide ? "w-[36rem]" : "w-[27.5rem]") : "w-0 border-l-0",
      )}
    />
  );
};

interface ClassroomDockPaneProps {
  open: boolean;
  title: React.ReactNode;
  icon: React.ReactNode;
  iconToneClassName?: string;
  headerActions?: React.ReactNode;
  hideClose?: boolean;
  onBack?: () => void;
  backLabel?: string;
  closeDisabled?: boolean;
  closeTooltip?: string;
  /** 专注模式（如限时测评答题中）：浮于模糊遮罩之上居中显示 */
  elevated?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export const ClassroomDockPane: React.FC<ClassroomDockPaneProps> = ({
  open,
  title,
  icon,
  iconToneClassName = "bg-[var(--ws-color-primary-soft)] text-[var(--ws-color-primary)]",
  headerActions,
  hideClose = false,
  onBack,
  backLabel = "返回列表",
  closeDisabled = false,
  closeTooltip = "关闭",
  elevated = false,
  onClose,
  children,
}) => {
  const dock = useClassroomDock();
  if (!open) return null;

  const isDocked = Boolean(dock?.dockHost && !elevated);
  const target = isDocked ? dock!.dockHost! : document.body;

  const content = (
    <TooltipProvider delayDuration={120}>
      <div
        className={cn(
          "flex flex-col overflow-hidden bg-[var(--ws-color-surface)]",
          isDocked
            ? "h-full w-full"
            : elevated
              ? "ai-c1-panel fixed left-1/2 top-1/2 z-[var(--ws-z-modal)] max-h-[86vh] min-h-[26rem] w-[min(92vw,46rem)] -translate-x-1/2 -translate-y-1/2"
              : "ai-c1-panel fixed right-4 top-20 bottom-4 z-[var(--ws-z-floating-panel)] w-[min(92vw,28rem)]",
        )}
      >
        <div
          className={cn(
            "ai-c1-panel-header shrink-0 select-none",
            elevated && "min-h-[3.25rem] px-5",
          )}
        >
          <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-[var(--ws-color-text)]">
            {onBack ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={backLabel}
                    className="ai-c1-panel-action -ml-1 h-7 w-7 shrink-0"
                    onClick={onBack}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{backLabel}</TooltipContent>
              </Tooltip>
            ) : null}
            <span
              className={cn(
                "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--ws-radius-sm)]",
                iconToneClassName,
              )}
            >
              {icon}
            </span>
            <span className="truncate">{title}</span>
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            {headerActions}
            {isDocked && dock ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={dock.wide ? "切换标准宽度" : "切换宽屏视图"}
                    className="ai-c1-panel-action h-8 w-8"
                    onClick={dock.toggleWide}
                  >
                    {dock.wide ? (
                      <Minimize2 className="h-3.5 w-3.5" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{dock.wide ? "标准宽度" : "宽屏视图"}</TooltipContent>
              </Tooltip>
            ) : null}
            {!hideClose ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="关闭窗口"
                    className="ai-c1-panel-action h-8 w-8"
                    disabled={closeDisabled}
                    onClick={onClose}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{closeTooltip}</TooltipContent>
              </Tooltip>
            ) : null}
          </div>
        </div>
        {children}
      </div>
    </TooltipProvider>
  );

  return ReactDOM.createPortal(content, target);
};
