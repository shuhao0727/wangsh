import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import PdfCanvasVirtualViewer from "./PdfCanvasVirtualViewer";

const pdf = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock("@/utils/pdfInit", () => ({ getPdfJs: async () => pdf }));

let lastObserverCallback: ((entries: IntersectionObserverEntry[]) => void) | null = null;

beforeEach(() => {
  pdf.getDocument.mockReset();
  lastObserverCallback = null;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: (entries: IntersectionObserverEntry[]) => void) {
        lastObserverCallback = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("PDF preview loads normal page metadata with cloned data buffer and renders watermark", async () => {
  const data = new Uint8Array([37, 80, 68, 70]);
  const doc = {
    numPages: 1,
    destroy: vi.fn(async () => {}),
    getPage: vi.fn(async () => ({ getViewport: () => ({ width: 120, height: 160 }) })),
  };
  pdf.getDocument.mockReturnValue({ promise: Promise.resolve(doc), destroy: vi.fn() });
  const onPdfLoaded = vi.fn();

  const view = render(
    <PdfCanvasVirtualViewer data={data} watermarkText="王同学" onPdfLoaded={onPdfLoaded} />,
  );

  await waitFor(() => expect(view.container.querySelector("#page-1 canvas")).not.toBeNull());
  expect(pdf.getDocument).toHaveBeenCalledTimes(1);
  const arg = pdf.getDocument.mock.calls[0][0] as { data: Uint8Array };
  expect(arg.data).toEqual(data);
  expect(arg.data.buffer).not.toBe(data.buffer);
  expect(onPdfLoaded).toHaveBeenCalledWith(doc);
  expect(view.container.querySelector(".ws-pdf-watermark-layer")).not.toBeNull();
});

test("replaces PDF cleanly, destroys prior proxy on switch/unmount, and skips null", async () => {
  const doc1 = { numPages: 0, destroy: vi.fn(async () => {}) };
  const doc2 = { numPages: 0, destroy: vi.fn(async () => {}) };
  pdf.getDocument
    .mockReturnValueOnce({ promise: Promise.resolve(doc1), destroy: vi.fn() })
    .mockReturnValueOnce({ promise: Promise.resolve(doc2), destroy: vi.fn() });

  const first = new Uint8Array([1]);
  const second = new Uint8Array([2]);
  const view = render(<PdfCanvasVirtualViewer data={null} />);
  expect(pdf.getDocument).not.toHaveBeenCalled();

  await act(async () => {
    view.rerender(<PdfCanvasVirtualViewer data={first} />);
  });
  await waitFor(() => expect(pdf.getDocument).toHaveBeenCalledTimes(1));

  await act(async () => {
    view.rerender(<PdfCanvasVirtualViewer data={second} />);
  });
  await waitFor(() => expect(doc1.destroy).toHaveBeenCalled());

  view.unmount();
  await waitFor(() => expect(doc2.destroy).toHaveBeenCalled());
});

test("does not re-parse PDF document when zoom scale changes and reports visible page", async () => {
  const data = new Uint8Array([37, 80, 68, 70]);
  const doc = {
    numPages: 2,
    destroy: vi.fn(async () => {}),
    getPage: vi.fn(async () => ({ getViewport: () => ({ width: 200, height: 300 }) })),
  };
  pdf.getDocument.mockReturnValue({ promise: Promise.resolve(doc), destroy: vi.fn() });
  const onVisiblePageChange = vi.fn();

  const view = render(
    <PdfCanvasVirtualViewer data={data} scale={1} onVisiblePageChange={onVisiblePageChange} />,
  );
  await waitFor(() => expect(pdf.getDocument).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(view.container.querySelector("#page-2")).not.toBeNull());

  await act(async () => {
    view.rerender(
      <PdfCanvasVirtualViewer data={data} scale={1.5} onVisiblePageChange={onVisiblePageChange} />,
    );
  });
  expect(pdf.getDocument).toHaveBeenCalledTimes(1);
  const frameEl = view.container.querySelector(".ws-pdf-page-frame") as HTMLElement;
  expect(frameEl.style.width).toBe("calc(var(--ws-space-unit) * 75.00)");

  const page2El = view.container.querySelector("#page-2") as HTMLElement;
  act(() => {
    lastObserverCallback?.([
      {
        target: page2El,
        isIntersecting: true,
        intersectionRatio: 0.75,
      } as unknown as IntersectionObserverEntry,
    ]);
  });
  expect(onVisiblePageChange).toHaveBeenCalledWith(2);
});

test("cancels stale in-flight page render on rapid zoom and re-renders at latest scale", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    {} as CanvasRenderingContext2D,
  );
  const data = new Uint8Array([37, 80, 68, 70]);
  let resolveFirstRender!: () => void;
  const cancelFirst = vi.fn(() => {
    resolveFirstRender();
  });
  const renderCalls: Array<{ scale: number }> = [];
  const doc = {
    numPages: 1,
    destroy: vi.fn(async () => {}),
    getPage: vi.fn(async () => ({
      getViewport: ({ scale }: { scale: number }) => {
        const scaledW = 200 * scale;
        const scaledH = 300 * scale;
        return { width: scaledW, height: scaledH };
      },
      render: ({ viewport }: { viewport: { width: number } }) => {
        const appliedScale = Math.round((viewport.width / 200) * 100) / 100;
        renderCalls.push({ scale: appliedScale });
        if (renderCalls.length === 1) {
          return {
            cancel: cancelFirst,
            promise: new Promise<void>((resolve) => {
              resolveFirstRender = resolve;
            }),
          };
        }
        return {
          cancel: vi.fn(),
          promise: Promise.resolve(),
        };
      },
    })),
  };
  pdf.getDocument.mockReturnValue({ promise: Promise.resolve(doc), destroy: vi.fn() });

  const view = render(<PdfCanvasVirtualViewer data={data} scale={1} />);
  await waitFor(() => expect(view.container.querySelector("#page-1")).not.toBeNull());
  const page1El = view.container.querySelector("#page-1") as HTMLElement;

  act(() => {
    lastObserverCallback?.([
      { target: page1El, isIntersecting: true, intersectionRatio: 1 } as unknown as IntersectionObserverEntry,
    ]);
  });
  await waitFor(() => expect(renderCalls).toEqual([{ scale: 1 }]));

  await act(async () => {
    view.rerender(<PdfCanvasVirtualViewer data={data} scale={1.5} />);
  });
  act(() => {
    lastObserverCallback?.([
      { target: page1El, isIntersecting: true, intersectionRatio: 1 } as unknown as IntersectionObserverEntry,
    ]);
  });

  await waitFor(() => expect(cancelFirst).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(renderCalls).toEqual([{ scale: 1 }, { scale: 1.5 }]));
  expect(pdf.getDocument).toHaveBeenCalledTimes(1);
});
