import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { inferDigit, layerNames } from "./digitModel";
import {
  createNetworkAnimState,
  GRID_COLS,
  GRID_ROWS,
  hitTestNetworkNode,
  renderNetworkCanvas,
  resolveNetworkPalette,
  STAGE_H,
  STAGE_W,
  stepNetworkAnimation,
  type HoverTarget,
  type NetworkAnimState,
  type NetworkPalette,
  type RenderInput,
} from "./networkCanvasRenderer";

type Props = {
  result: ReturnType<typeof inferDigit>;
  layer: number;
  running: boolean;
  reduced: boolean;
  onToggle: (index: number) => void;
  onPaint?: (index: number, nextValue: number) => void;
};

export function NetworkDiagram({
  result,
  layer,
  running,
  reduced,
  onToggle,
  onPaint,
}: Props) {
  const [focus, setFocus] = useState(0);
  const [cursorPointer, setCursorPointer] = useState(false);
  const [hasViewport, setHasViewport] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cellsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const dragValueRef = useRef<number | null>(null);
  const suppressClickIndexRef = useRef<number | null>(null);

  const hoveredPixelRef = useRef<number | null>(null);
  const hoveredNodeRef = useRef<HoverTarget | null>(null);
  const animStateRef = useRef<NetworkAnimState | null>(null);
  const paletteRef = useRef<NetworkPalette | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const rafIdRef = useRef<number>(0);

  const pixels = result.activations[0];
  const empty = result.prediction === null;

  const latestInputRef = useRef<RenderInput>({
    activations: result.activations,
    scores: result.scores,
    prediction: result.prediction,
    layer,
    running,
    reduced,
    hoveredPixel: null,
    hoveredNode: null,
  });

  latestInputRef.current = {
    activations: result.activations,
    scores: result.scores,
    prediction: result.prediction,
    layer,
    running,
    reduced,
    hoveredPixel: hoveredPixelRef.current,
    hoveredNode: hoveredNodeRef.current,
  };

  const syncCanvasSize = useCallback((): boolean => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return false;
    const rect = stage.getBoundingClientRect();
    const visible = rect.width > 0 && rect.height > 0;
    setHasViewport((prev) => (prev === visible ? prev : visible));
    if (!visible) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    return true;
  }, []);

  const drawSingleFrame = useCallback((dt: number, snapInstant = false) => {
    const canvas = canvasRef.current;
    const ctx = ctxRef.current;
    if (!canvas || !ctx) return;
    if (!paletteRef.current) {
      paletteRef.current = resolveNetworkPalette();
    }
    const currentInput: RenderInput = {
      ...latestInputRef.current,
      reduced: snapInstant ? true : latestInputRef.current.reduced,
      hoveredPixel: hoveredPixelRef.current,
      hoveredNode: hoveredNodeRef.current,
    };
    if (!animStateRef.current) {
      animStateRef.current = createNetworkAnimState(currentInput);
    }
    stepNetworkAnimation(animStateRef.current, currentInput, paletteRef.current, dt);
    const scaleX = canvas.width / STAGE_W;
    const scaleY = canvas.height / STAGE_H;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    renderNetworkCanvas(ctx, animStateRef.current, currentInput, paletteRef.current);
  }, []);

  // 结束画板拖拽绘制
  useEffect(() => {
    const finishDrag = () => {
      dragValueRef.current = null;
    };
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    return () => {
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
    };
  }, []);

  // 初始化 Canvas 上下文与尺寸观察
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctxRef.current = ctx;
    animStateRef.current = createNetworkAnimState(latestInputRef.current);
    if (syncCanvasSize()) {
      paletteRef.current = resolveNetworkPalette();
      drawSingleFrame(0, latestInputRef.current.reduced || latestInputRef.current.prediction === null);
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        if (syncCanvasSize()) {
          drawSingleFrame(0);
        }
      });
      resizeObserver.observe(stage);
    }

    return () => {
      resizeObserver?.disconnect();
      ctxRef.current = null;
    };
  }, [drawSingleFrame, syncCanvasSize]);

  // 60fps 连续光流仅在画布具可见尺寸、动态运行且非减少动态/非空画板时开启
  useEffect(() => {
    const stopLoop = () => {
      if (rafIdRef.current !== 0) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
      }
    };

    if (!ctxRef.current || !hasViewport) {
      stopLoop();
      return;
    }

    if (!running || reduced || empty) {
      stopLoop();
      drawSingleFrame(0.016, reduced || empty);
      return;
    }

    let disposed = false;
    let lastTime = performance.now();

    const tickFrame = (now: number) => {
      if (disposed) return;
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      drawSingleFrame(dt);
      if (!document.hidden) {
        rafIdRef.current = window.requestAnimationFrame(tickFrame);
      } else {
        rafIdRef.current = 0;
      }
    };

    stopLoop();
    rafIdRef.current = window.requestAnimationFrame(tickFrame);

    return () => {
      disposed = true;
      stopLoop();
    };
  }, [hasViewport, running, reduced, empty, drawSingleFrame]);

  // 暂停状态下用户修改像素或切换层时，播放约 700ms 弹性过渡后自动停帧；减少动态或空画板瞬时重绘
  useEffect(() => {
    if (!ctxRef.current || !hasViewport || running) return;
    if (reduced || empty) {
      drawSingleFrame(0.016, true);
      return;
    }

    let disposed = false;
    let lastTime = performance.now();
    const stopAt = lastTime + 720;

    const settleFrame = (now: number) => {
      if (disposed) return;
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      drawSingleFrame(dt);
      if (now < stopAt && !document.hidden) {
        rafIdRef.current = window.requestAnimationFrame(settleFrame);
      } else {
        rafIdRef.current = 0;
      }
    };

    if (rafIdRef.current !== 0) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = 0;
    }
    rafIdRef.current = window.requestAnimationFrame(settleFrame);

    return () => {
      disposed = true;
      if (rafIdRef.current !== 0) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
      }
    };
  }, [hasViewport, result, layer, running, reduced, empty, drawSingleFrame]);

  function moveFocus(next: number) {
    setFocus(next);
    cellsRef.current[next]?.focus();
  }

  function handleCellKey(index: number, event: KeyboardEvent<HTMLButtonElement>) {
    const row = Math.floor(index / GRID_COLS);
    const col = index % GRID_COLS;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      moveFocus(row * GRID_COLS + Math.max(0, col - 1));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      moveFocus(row * GRID_COLS + Math.min(GRID_COLS - 1, col + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus(Math.max(0, row - 1) * GRID_COLS + col);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      moveFocus(Math.min(GRID_ROWS - 1, row + 1) * GRID_COLS + col);
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      onToggle(index);
    }
  }

  function handleCellPointerDown(index: number, event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    const nextValue = pixels[index] ? 0 : 1;
    dragValueRef.current = nextValue;
    suppressClickIndexRef.current = index;
    if (onPaint) {
      onPaint(index, nextValue);
    } else {
      onToggle(index);
    }
  }

  function handleCellPointerEnter(index: number) {
    hoveredPixelRef.current = index;
    hoveredNodeRef.current = null;
    if (!running || reduced) drawSingleFrame(0);
    const dragVal = dragValueRef.current;
    if (dragVal === null || pixels[index] === dragVal) return;
    if (onPaint) {
      onPaint(index, dragVal);
    } else {
      onToggle(index);
    }
  }

  function handleCellClick(index: number) {
    if (suppressClickIndexRef.current === index) {
      suppressClickIndexRef.current = null;
      return;
    }
    onToggle(index);
  }

  function handleStagePointerMove(event: PointerEvent<HTMLDivElement>) {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const stageX = ((event.clientX - rect.left) / rect.width) * STAGE_W;
    const stageY = ((event.clientY - rect.top) / rect.height) * STAGE_H;
    const hit = hitTestNetworkNode(stageX, stageY);
    const changed =
      hit?.layer !== hoveredNodeRef.current?.layer ||
      hit?.index !== hoveredNodeRef.current?.index;
    hoveredNodeRef.current = hit;
    const nextPointer = hit !== null;
    if (nextPointer !== cursorPointer) {
      setCursorPointer(nextPointer);
    }
    if (changed && (!running || reduced)) {
      drawSingleFrame(0);
    }
  }

  function handleStagePointerLeave() {
    hoveredNodeRef.current = null;
    hoveredPixelRef.current = null;
    if (cursorPointer) setCursorPointer(false);
    if (!running || reduced) {
      drawSingleFrame(0);
    }
  }

  const litCount = pixels.filter(Boolean).length;
  const srStatus = empty
    ? "神经网络输入画板为空，请点亮任意像素。"
    : `神经网络当前停留在${layerNames[layer]}，已点亮 ${litCount} 个像素，当前预测数字为 ${result.prediction}。`;

  return (
    <div className="hd-diagram-scroll">
      <div
        ref={stageRef}
        className={`hd-stage${cursorPointer ? " hd-stage--hovering" : ""}`}
        onPointerMove={handleStagePointerMove}
        onPointerLeave={handleStagePointerLeave}
      >
        <canvas
          ref={canvasRef}
          className="hd-canvas"
          aria-hidden="true"
        />

        <div
          className="hd-grid-overlay"
          role="group"
          aria-label="数字画板，点击或拖动绘制 5×7 像素"
          onPointerLeave={() => {
            hoveredPixelRef.current = null;
            if (!running || reduced) drawSingleFrame(0);
          }}
        >
          {pixels.map((value, index) => {
            const row = Math.floor(index / GRID_COLS) + 1;
            const col = (index % GRID_COLS) + 1;
            const lit = Boolean(value);
            return (
              <button
                key={index}
                ref={(el) => {
                  cellsRef.current[index] = el;
                }}
                type="button"
                className="hd-grid-cell"
                tabIndex={focus === index ? 0 : -1}
                aria-label={`第 ${row} 行第 ${col} 列`}
                aria-pressed={lit}
                onFocus={() => setFocus(index)}
                onPointerDown={(event) => handleCellPointerDown(index, event)}
                onPointerEnter={() => handleCellPointerEnter(index)}
                onClick={() => handleCellClick(index)}
                onKeyDown={(event) => handleCellKey(index, event)}
              />
            );
          })}
        </div>

        <p className="sr-only">{srStatus}</p>
      </div>
    </div>
  );
}
