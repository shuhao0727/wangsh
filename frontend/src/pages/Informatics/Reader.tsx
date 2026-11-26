import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  RotateCcw,
  Search,
  Menu,
  ArrowLeft,
  FileText,
  List,
  Folder,
  FolderOpen,
  ChevronRight,
  TriangleAlert,
  BookOpen,
  ExternalLink,
  Minus,
  Plus,
  X,
} from "lucide-react";
import EmptyState from "@components/Common/EmptyState";
import { publicTypstNotesApi } from "@services";
import type { PublicTypstNote, PublicTypstNoteListItem } from "@services";
import {
  isCanceledTypstRequest,
  isUncompiledPdfError as checkUncompiledPdfError,
} from "@/services/informatics/publicTypstNotes";
import PdfCanvasVirtualViewer, {
  type PdfCanvasVirtualViewerHandle,
} from "@components/Pdf/PdfCanvasVirtualViewer";
import { useDebounce } from "@hooks/useDebounce";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import readerEmptyUrl from "@/assets/informatics/reader-empty.svg";
import "./Informatics.css";

type PdfOutlineItem = {
  title: string;
  level: number;
  pageNumber: number;
};

type PdfOutlineNode = {
  title?: string;
  dest?: unknown;
  items?: PdfOutlineNode[];
};

type PdfDocumentLike = {
  numPages?: number;
  getOutline?: () => Promise<PdfOutlineNode[] | null>;
  getDestination?: (name: string) => Promise<unknown>;
  getPageIndex?: (ref: object) => Promise<number>;
};

type HttpErrorLike = {
  status?: unknown;
  message?: unknown;
  response?: {
    status?: unknown;
    data?: {
      detail?: unknown;
    };
  };
};

const extractErrorStatus = (err: unknown): number | null => {
  if (!err || typeof err !== "object") return null;
  const e = err as HttpErrorLike;
  if (typeof e.status === "number") return e.status;
  if (typeof e.response?.status === "number") return e.response.status;
  return null;
};

const extractErrorMessage = (err: unknown, fallback: string): string => {
  if (err && typeof err === "object") {
    const e = err as HttpErrorLike;
    const detail = e.response?.data?.detail;
    if (typeof detail === "string" && detail.trim()) return detail;
    if (typeof e.message === "string" && e.message.trim()) return e.message;
  }
  return fallback;
};

type TreeNode = {
  title: React.ReactNode;
  key: string;
  children?: TreeNode[];
  isLeaf?: boolean;
  icon?: React.ReactNode;
  expandedIcon?: React.ReactNode;
  kind?: "folder" | "note" | "outline";
  outlineLevel?: number;
  ariaLabel?: string;
  tooltip?: string;
};

type TreeOptions = {
  expandedKeys: string[];
  selectedKeys?: string[];
  activeBranchKeys?: Set<string>;
  onToggle: (key: string) => void;
  onSelect: (key: string) => void;
};

const DEFAULT_PDF_SCALE = 1.35;
const ZOOM_STEPS = [75, 85, 100, 115, 130, 150] as const;

const formatDate = (value?: string): string => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const formatTime = (date: Date): string => {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
};

const formatCategoryPath = (path?: string): string => {
  if (!path) return "";
  return path
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" / ");
};

const toPlainText = (node: React.ReactNode): string => {
  if (node == null) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(toPlainText).join("");
  if (React.isValidElement(node)) {
    return toPlainText((node as React.ReactElement<{ children?: React.ReactNode }>).props?.children);
  }
  return "";
};

const renderTreeNodes = (
  nodes: TreeNode[],
  options: TreeOptions,
  depth = 0,
): React.ReactNode => {
  return nodes.map((node) => {
    const key = String(node.key);
    const hasChildren = Boolean(node.children?.length);
    const expanded = hasChildren && options.expandedKeys.includes(key);
    const selected = Boolean(options.selectedKeys?.includes(key));
    const isFolder = node.kind === "folder";
    const isLeafNote = node.kind === "note";
    const isOutline = node.kind === "outline";
    const isActiveBranch = Boolean(isFolder && options.activeBranchKeys?.has(key));
    const outlineLevel = isOutline ? Math.min(Math.max(node.outlineLevel ?? 1, 1), 4) : undefined;
    const nodeAriaLabel = node.ariaLabel || toPlainText(node.title).trim() || "文档节点";
    const iconNode = expanded && node.expandedIcon ? node.expandedIcon : node.icon;

    const rowClasses = [
      "appearance-none",
      "informatics-tree-row",
      isFolder ? "informatics-tree-row--folder" : "",
      isLeafNote ? "informatics-tree-row--leaf" : "",
      isOutline ? "informatics-tree-row--outline" : "",
      selected ? "informatics-tree-row-selected" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <div
        key={key}
        className="informatics-tree-branch"
        data-depth={depth}
        data-kind={node.kind}
      >
        <button
          type="button"
          className={rowClasses}
          data-depth={depth}
          data-level={outlineLevel}
          data-active-branch={isActiveBranch ? "true" : undefined}
          title={node.tooltip}
          aria-label={nodeAriaLabel}
          aria-expanded={isFolder && hasChildren ? expanded : undefined}
          aria-current={selected ? "page" : undefined}
          onClick={() => {
            if (isFolder && hasChildren) {
              options.onToggle(key);
            } else {
              options.onSelect(key);
            }
          }}
        >
          {isFolder ? (
            <span className="informatics-tree-switcher" aria-hidden="true">
              <ChevronRight
                className={`informatics-tree-chevron h-3 w-3 ${expanded ? "informatics-tree-chevron--open" : ""}`}
              />
            </span>
          ) : null}
          {isOutline ? (
            <span
              className="informatics-outline-dot"
              data-level={outlineLevel}
              aria-hidden="true"
            />
          ) : null}
          {iconNode ? (
            <span className="informatics-tree-icon" aria-hidden="true">
              {iconNode}
            </span>
          ) : null}
          <span className="min-w-0 flex-1">{node.title}</span>
        </button>

        {hasChildren && expanded ? (
          <div
            className={`informatics-tree-children ${isOutline ? "informatics-tree-children--outline" : ""}`}
            data-depth={depth + 1}
            role="group"
          >
            {renderTreeNodes(node.children || [], options, depth + 1)}
          </div>
        ) : null}
      </div>
    );
  });
};

const InformaticsReaderPage: React.FC = () => {
  const screens = useBreakpoint();
  const isMobile = !screens.md;

  const [listLoading, setListLoading] = useState(false);
  const [items, setItems] = useState<PublicTypstNoteListItem[]>([]);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 500);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [activeNote, setActiveNote] = useState<PublicTypstNote | null>(null);
  const selectedItem = useMemo(
    () => items.find((item) => item.id === selectedId) || null,
    [items, selectedId],
  );

  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfRechecking, setPdfRechecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string>("");
  const [pdfError, setPdfError] = useState<string>("");
  const [pdfErrorStatus, setPdfErrorStatus] = useState<number | null>(null);
  const renderTokenRef = useRef(0);
  const noteAbortRef = useRef<AbortController | null>(null);
  const [outline, setOutline] = useState<PdfOutlineItem[]>([]);
  const [activeOutlineKey, setActiveOutlineKey] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number>(0);
  const rightScrollRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<PdfCanvasVirtualViewerHandle | null>(null);
  const [rawPdfData, setRawPdfData] = useState<Uint8Array | null>(null);
  const outlineTokenRef = useRef(0);

  const [zoom, setZoom] = useState<number>(100);
  const [activeTab, setActiveTab] = useState<string>("docs");
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [docExpandedKeys, setDocExpandedKeys] = useState<string[]>([]);
  const [outlineExpandedKeys, setOutlineExpandedKeys] = useState<string[]>([]);

  // 目录是否可能被后端上限截断（仅在未搜索时提示）
  const [truncated, setTruncated] = useState(false);

  const pdfScale = useMemo(
    () => Number((DEFAULT_PDF_SCALE * (zoom / 100)).toFixed(2)),
    [zoom],
  );

  const pdfMaxWidth = useMemo(
    () => Math.round(980 * Math.max(1, zoom / 100)),
    [zoom],
  );

  // PDF.js 会将 Uint8Array 底层 ArrayBuffer 转移给 Worker；每次缩放传入独立副本避免 detached buffer
  const viewerPdfData = useMemo(
    () => (rawPdfData && Number.isFinite(pdfScale) ? rawPdfData.slice() : null),
    [rawPdfData, pdfScale],
  );

  const loadList = useCallback(async () => {
    setListLoading(true);
    try {
      // 后端 limit 上限为 100；拿满 100 条说明可能还有更多未返回，
      // 明确提示用户使用搜索，避免"目录看起来完整"造成误解。
      const res = await publicTypstNotesApi.list({
        limit: 100,
        search: debouncedSearch.trim() || undefined,
      });
      setItems(res || []);
      setTruncated((res?.length ?? 0) >= 100 && !debouncedSearch.trim());
      if (res?.length && !isMobile) {
        setSelectedId((prev) => prev ?? res[0].id);
      }
    } catch (e: unknown) {
      const msg = extractErrorMessage(e, "加载目录失败");
      showMessage.error(msg);
    } finally {
      setListLoading(false);
    }
  }, [debouncedSearch, isMobile]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const loadNote = useCallback(
    async (
      id: number,
      cacheKey?: string | number,
      options?: { isRecheck?: boolean },
    ) => {
      const isRecheck = Boolean(options?.isRecheck);
      noteAbortRef.current?.abort();
      const controller = new AbortController();
      noteAbortRef.current = controller;

      const token = ++renderTokenRef.current;
      outlineTokenRef.current = token;
      if (isRecheck) {
        setPdfRechecking(true);
      } else {
        setPdfLoading(true);
        setPdfError("");
        setPdfErrorStatus(null);
        setLastCheckedAt("");
        setOutline([]);
        setActiveOutlineKey(null);
        setPageCount(0);
        setRawPdfData(null);
      }
      try {
        const note = await publicTypstNotesApi.get(id, {
          signal: controller.signal,
          silent: true,
        });
        if (renderTokenRef.current !== token) return;
        setActiveNote(note);

        if (note.pdf_ready === false) {
          setPdfErrorStatus(404);
          setPdfError("PDF 暂未生成，请联系管理员编译");
          if (isRecheck) {
            setLastCheckedAt(formatTime(new Date()));
          }
          return;
        }

        const blob = await publicTypstNotesApi.exportPdf(
          id,
          isRecheck ? Date.now() : note?.updated_at || cacheKey || Date.now(),
          {
            signal: controller.signal,
            silent: true,
            forceRecheck: isRecheck,
            cacheVersionKey: note?.updated_at,
          },
        );
        const data = new Uint8Array(await blob.arrayBuffer());
        if (renderTokenRef.current !== token) return;
        setPdfError("");
        setPdfErrorStatus(null);
        setLastCheckedAt("");
        setRawPdfData(data);
      } catch (e: unknown) {
        if (isCanceledTypstRequest(e) || renderTokenRef.current !== token) return;
        const status = extractErrorStatus(e);
        const msg = extractErrorMessage(e, "加载内容失败");
        const uncompiled = checkUncompiledPdfError(status, msg);
        setPdfErrorStatus(status);
        setPdfError(msg);
        if (isRecheck) {
          setLastCheckedAt(formatTime(new Date()));
        }
        // 未编译讲义由居中状态卡平稳承接，不再重复弹出红色报错 Toast
        if (!uncompiled) {
          showMessage.error(msg);
        }
      } finally {
        if (renderTokenRef.current === token) {
          setPdfLoading(false);
          setPdfRechecking(false);
        }
      }
    },
    [],
  );

  const handleManualRefresh = useCallback(async () => {
    await loadList();
    if (selectedId) {
      await loadNote(selectedId, Date.now(), { isRecheck: true });
    }
  }, [loadList, selectedId, loadNote]);

  useEffect(() => {
    if (!selectedId) {
      noteAbortRef.current?.abort();
      setActiveNote(null);
      setRawPdfData(null);
      setOutline([]);
      setActiveOutlineKey(null);
      setPageCount(0);
      setPdfError("");
      setPdfErrorStatus(null);
      setPdfRechecking(false);
      setLastCheckedAt("");
      return;
    }
    void loadNote(selectedId, selectedItem?.updated_at || Date.now());
    return () => {
      noteAbortRef.current?.abort();
      renderTokenRef.current += 1;
      outlineTokenRef.current += 1;
    };
  }, [selectedId, selectedItem?.updated_at, loadNote]);

  useEffect(() => {
    const el = rightScrollRef.current;
    if (!el) return;
    const prevent = (e: Event) => e.preventDefault();
    el.addEventListener("contextmenu", prevent);
    el.addEventListener("copy", prevent);
    el.addEventListener("cut", prevent);
    el.addEventListener("paste", prevent);
    return () => {
      el.removeEventListener("contextmenu", prevent);
      el.removeEventListener("copy", prevent);
      el.removeEventListener("cut", prevent);
      el.removeEventListener("paste", prevent);
    };
  }, [isMobile, selectedId]);

  const treeData = useMemo<TreeNode[]>(() => {
    const collator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" });
    const getNodeSortKey = (key: string) => key.replace(/^cat:/, "").replace(/^note:/, "");

    type MutableCatNode = TreeNode & {
      catLabel?: string;
      noteCount?: number;
    };

    const root: MutableCatNode = { title: "root", key: "root", children: [] };
    const catMap = new Map<string, MutableCatNode>();
    catMap.set("", root);

    const ensureCatNode = (path: string) => {
      const norm = (path || "").trim();
      if (catMap.has(norm)) return catMap.get(norm)!;
      const parts = norm
        .split("/")
        .map((x) => x.trim())
        .filter(Boolean);
      let curPath = "";
      let cur = root;
      for (const p of parts) {
        curPath = curPath ? `${curPath}/${p}` : p;
        if (!catMap.has(curPath)) {
          const node: MutableCatNode = {
            title: p,
            catLabel: p,
            noteCount: 0,
            key: `cat:${curPath}`,
            kind: "folder",
            ariaLabel: `分类 ${p}`,
            children: [],
            icon: <Folder className="h-3.5 w-3.5" />,
            expandedIcon: <FolderOpen className="h-3.5 w-3.5" />,
          };
          cur.children = cur.children || [];
          cur.children.push(node);
          catMap.set(curPath, node);
        }
        cur = catMap.get(curPath)!;
      }
      return cur;
    };

    const sortedItems = [...items].sort((a, b) => {
      const ac = String(a.category_path || "");
      const bc = String(b.category_path || "");
      if (ac !== bc) return collator.compare(ac, bc);
      const an = String(a.source_path || "").split("/").pop() || String(a.title || "");
      const bn = String(b.source_path || "").split("/").pop() || String(b.title || "");
      return collator.compare(an, bn);
    });

    for (const it of sortedItems) {
      const cat = (it.category_path || "").trim();
      const catNode = ensureCatNode(cat || "未分类");
      catNode.children = catNode.children || [];
      const sourceName = String(it.source_path || "").split("/").pop() || "";
      const sourceStem = sourceName ? sourceName.replace(/\.typ$/i, "") : "";
      const primaryTitle = sourceStem || it.title;
      const tooltipTitle =
        it.title && sourceStem && it.title !== sourceStem
          ? `${primaryTitle}（${it.title}）`
          : primaryTitle;
      catNode.children.push({
        key: `note:${it.id}`,
        isLeaf: true,
        kind: "note",
        ariaLabel: primaryTitle,
        tooltip: tooltipTitle,
        icon: <FileText className="h-3.5 w-3.5" />,
        title: (
          <span className="informatics-note-title">
            {primaryTitle}
          </span>
        ),
      });
    }

    const sortAndCount = (node: MutableCatNode): number => {
      if (!node.children) return node.kind === "note" ? 1 : 0;
      node.children.sort((a, b) => {
        const aKey = String(a.key);
        const bKey = String(b.key);
        const aIsCat = aKey.startsWith("cat:");
        const bIsCat = bKey.startsWith("cat:");
        if (aIsCat !== bIsCat) return aIsCat ? -1 : 1;
        if (!aIsCat && !bIsCat) return 0;
        return collator.compare(getNodeSortKey(aKey), getNodeSortKey(bKey));
      });
      let total = 0;
      for (const child of node.children) {
        total += sortAndCount(child as MutableCatNode);
      }
      if (node.kind === "folder" && node.catLabel) {
        node.noteCount = total;
        node.ariaLabel = `${node.catLabel}（${total} 篇）`;
        node.tooltip = node.catLabel;
        node.title = (
          <div className="informatics-folder-label">
            <span className="informatics-folder-name">{node.catLabel}</span>
            <span className="informatics-folder-count">{total}</span>
          </div>
        );
      }
      return total;
    };

    sortAndCount(root);
    return root.children || [];
  }, [items]);

  const collectBranchKeys = useCallback((nodes: TreeNode[]) => {
    const keys: string[] = [];
    const walk = (arr: TreeNode[]) => {
      arr.forEach((node) => {
        if (node.children?.length) {
          keys.push(String(node.key));
          walk(node.children);
        }
      });
    };
    walk(nodes);
    return keys;
  }, []);

  useEffect(() => {
    if (debouncedSearch.trim()) {
      setDocExpandedKeys(collectBranchKeys(treeData));
      return;
    }
    setDocExpandedKeys((prev) => {
      if (prev.length > 0) return prev;
      const initialKeys: string[] = [];
      if (treeData[0]) {
        initialKeys.push(String(treeData[0].key));
      }
      const cat = String(selectedItem?.category_path || "").trim();
      if (cat) {
        const parts = cat
          .split("/")
          .map((x) => x.trim())
          .filter(Boolean);
        let cur = "";
        for (const p of parts) {
          cur = cur ? `${cur}/${p}` : p;
          initialKeys.push(`cat:${cur}`);
        }
      } else if (selectedItem) {
        initialKeys.push("cat:未分类");
      }
      return Array.from(new Set(initialKeys));
    });
  }, [treeData, debouncedSearch, collectBranchKeys, selectedItem]);

  const outlineTreeData = useMemo<TreeNode[]>(() => {
    if (!outline.length) return [];
    const minLevel = outline.reduce(
      (min, it) => Math.min(min, Math.max(1, Number(it.level) || 1)),
      Infinity,
    );
    const roots: TreeNode[] = [];
    const stack: Array<{ level: number; node: TreeNode }> = [];
    outline.forEach((it, idx) => {
      const rawLevel = Math.max(1, Number(it.level) || 1);
      const level = rawLevel - minLevel + 1;
      const key = `outline:${idx}`;
      const node: TreeNode = {
        key,
        isLeaf: true,
        kind: "outline",
        outlineLevel: level,
        ariaLabel: `${it.title}，第 ${it.pageNumber} 页`,
        tooltip: it.title,
        title: (
          <div className="informatics-outline-label">
            <span
              className={`informatics-outline-title ${level > 1 ? "informatics-outline-title--sub" : ""}`}
            >
              {it.title}
            </span>
            <span className="informatics-outline-page">p.{it.pageNumber}</span>
          </div>
        ),
      };
      while (stack.length && stack[stack.length - 1].level >= rawLevel) {
        stack.pop();
      }
      if (!stack.length) {
        roots.push(node);
      } else {
        const parent = stack[stack.length - 1].node;
        parent.children = parent.children || [];
        parent.children.push(node);
      }
      stack.push({ level: rawLevel, node });
    });
    return roots;
  }, [outline]);

  useEffect(() => {
    setOutlineExpandedKeys(collectBranchKeys(outlineTreeData));
  }, [outlineTreeData, collectBranchKeys]);

  const outlinePageMap = useMemo(() => {
    const map = new Map<string, number>();
    outline.forEach((it, idx) => {
      map.set(`outline:${idx}`, it.pageNumber);
    });
    return map;
  }, [outline]);

  const scrollToPage = useCallback(
    (pageNumber: number) => {
      viewerRef.current?.scrollToPage(pageNumber);
      if (isMobile) {
        setMobileDrawerOpen(false);
      }
    },
    [isMobile],
  );

  const handlePdfLoaded = useCallback((pdf: PdfDocumentLike) => {
    const token = outlineTokenRef.current;
    const pages = Number(pdf?.numPages) || 0;
    if (outlineTokenRef.current === token) {
      setPageCount(pages);
    }
    void (async () => {
      try {
        const rawOutline = pdf?.getOutline ? await pdf.getOutline() : null;
        const flat: PdfOutlineItem[] = [];
        const walk = async (list: PdfOutlineNode[], level: number) => {
          for (const it of list || []) {
            let pageNumber = 1;
            try {
              let dest: unknown = it?.dest;
              if (typeof dest === "string" && pdf?.getDestination) {
                dest = await pdf.getDestination(dest);
              }
              if (Array.isArray(dest) && dest.length > 0) {
                const ref = dest[0];
                if (typeof ref === "object" && ref !== null && pdf?.getPageIndex) {
                  const pageIndex = await pdf.getPageIndex(ref);
                  pageNumber = Number(pageIndex) + 1;
                } else if (typeof ref === "number") {
                  pageNumber = ref + 1;
                }
              }
            } catch {
              pageNumber = 1;
            }
            flat.push({ title: it?.title || "未命名", level, pageNumber });
            if (it?.items?.length) await walk(it.items, level + 1);
          }
        };
        if (rawOutline) {
          await walk(rawOutline, 1);
        }
        if (outlineTokenRef.current === token) setOutline(flat);
      } catch {
        if (outlineTokenRef.current === token) setOutline([]);
      }
    })();
  }, []);

  const handleDocSelect = useCallback(
    (key: string) => {
      if (!key.startsWith("note:")) return;
      const noteId = Number(key.slice("note:".length));
      setSelectedId(noteId);
      const current = items.find((x) => x.id === noteId);
      const cat = String(current?.category_path || "").trim();
      if (cat) {
        const parts = cat
          .split("/")
          .map((x) => x.trim())
          .filter(Boolean);
        let cur = "";
        const keysToOpen: string[] = [];
        for (const p of parts) {
          cur = cur ? `${cur}/${p}` : p;
          keysToOpen.push(`cat:${cur}`);
        }
        setDocExpandedKeys((prev) => Array.from(new Set([...prev, ...keysToOpen])));
      } else {
        setDocExpandedKeys((prev) => Array.from(new Set([...prev, "cat:未分类"])));
      }
      if (isMobile) {
        setMobileDrawerOpen(false);
      }
    },
    [isMobile, items],
  );

  const canZoomOut = Boolean(rawPdfData) && !pdfLoading && zoom > ZOOM_STEPS[0];
  const canZoomIn =
    Boolean(rawPdfData) && !pdfLoading && zoom < ZOOM_STEPS[ZOOM_STEPS.length - 1];

  const handleZoomOut = useCallback(() => {
    setZoom((cur) => {
      const lower = [...ZOOM_STEPS].reverse().find((step) => step < cur);
      return lower ?? ZOOM_STEPS[0];
    });
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoom((cur) => {
      const higher = ZOOM_STEPS.find((step) => step > cur);
      return higher ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
    });
  }, []);

  const handleOpenInNewTab = useCallback(() => {
    if (!selectedId) return;
    window.open(`/informatics/${selectedId}`, "_blank", "noopener,noreferrer");
  }, [selectedId]);

  const displayTitle = selectedItem?.title || activeNote?.title || "竞赛讲义";
  const displayCategory = formatCategoryPath(selectedItem?.category_path);
  const displayUpdatedAt = formatDate(selectedItem?.updated_at || activeNote?.updated_at);
  const showPageCount = pageCount > 0 && !pdfLoading && !pdfError;
  const isZoomModified = zoom !== 100;
  const hasSearchQuery = Boolean(search.trim());
  const isUncompiledError = checkUncompiledPdfError(pdfErrorStatus, pdfError);

  const activeBranchKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!selectedItem) return keys;
    const cat = String(selectedItem.category_path || "").trim();
    if (!cat) {
      keys.add("cat:未分类");
      return keys;
    }
    const parts = cat
      .split("/")
      .map((part) => part.trim())
      .filter(Boolean);
    let cur = "";
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      keys.add(`cat:${cur}`);
    }
    return keys;
  }, [selectedItem]);

  const renderSearch = () => (
    <div className="informatics-sidebar-search">
      <div className="informatics-search-box">
        <Search className="informatics-search-icon" aria-hidden="true" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              void loadList();
            }
          }}
          placeholder="搜索讲义标题或分类..."
          aria-label="搜索文档"
          className={`informatics-search-input ${hasSearchQuery ? "informatics-search-input--has-value" : ""}`}
        />
        {hasSearchQuery ? (
          <button
            type="button"
            className="informatics-search-clear"
            aria-label="清空搜索"
            onClick={() => setSearch("")}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            onClick={() => {
              void handleManualRefresh();
            }}
            disabled={listLoading || pdfLoading}
            variant="outline"
            size="icon"
            className="informatics-refresh-btn"
            aria-busy={listLoading || pdfLoading}
            aria-label="刷新文档列表"
          >
            <RotateCcw
              className={`informatics-refresh-icon ${listLoading || pdfLoading ? "informatics-refresh-icon--spinning" : ""}`}
            />
          </Button>
        </TooltipTrigger>
        <TooltipContent>刷新讲义列表</TooltipContent>
      </Tooltip>
    </div>
  );

  const renderDocTree = () => (
    <div className="informatics-scroll-container">
      {listLoading ? (
        <div className="space-y-2 px-1 py-2" aria-label="正在加载讲义列表">
          <Skeleton className="h-7 w-2/3 rounded-[var(--ws-radius-sm)]" />
          <div className="space-y-1.5 pl-4">
            <Skeleton className="h-8 w-full rounded-[var(--ws-radius-sm)]" />
            <Skeleton className="h-8 w-11/12 rounded-[var(--ws-radius-sm)]" />
            <Skeleton className="h-8 w-full rounded-[var(--ws-radius-sm)]" />
          </div>
          <Skeleton className="mt-2 h-7 w-1/2 rounded-[var(--ws-radius-sm)]" />
          <div className="space-y-1.5 pl-4">
            <Skeleton className="h-8 w-11/12 rounded-[var(--ws-radius-sm)]" />
            <Skeleton className="h-8 w-full rounded-[var(--ws-radius-sm)]" />
          </div>
        </div>
      ) : items.length === 0 ? (
        hasSearchQuery ? (
          <EmptyState
            variant="no-results"
            title="未找到匹配讲义"
            description={`没有找到与「${search.trim()}」相关的竞赛讲义`}
            actionLabel="清空搜索"
            onAction={() => setSearch("")}
            className="px-4 py-10"
          />
        ) : (
          <EmptyState
            variant="no-data"
            title="暂无已发布讲义"
            description="当前还没有公开的竞赛讲义，稍后再来查看"
            actionLabel="重新加载"
            onAction={() => {
              void loadList();
            }}
            className="px-4 py-10"
          />
        )
      ) : (
        <div className="informatics-tree" role="tree" aria-label="竞赛讲义分类目录">
          {renderTreeNodes(treeData, {
            expandedKeys: docExpandedKeys,
            selectedKeys: selectedId ? [`note:${selectedId}`] : [],
            activeBranchKeys,
            onToggle: (key) => {
              setDocExpandedKeys((prev) => {
                if (prev.includes(key)) return prev.filter((it) => it !== key);
                return [...prev, key];
              });
            },
            onSelect: handleDocSelect,
          })}
        </div>
      )}
    </div>
  );

  const renderOutline = () => (
    <div className="informatics-scroll-container">
      {pdfLoading ? (
        <div className="space-y-2 px-1 py-2" aria-label="正在解析目录大纲">
          <Skeleton className="h-7 w-4/5 rounded-[var(--ws-radius-sm)]" />
          <Skeleton className="ml-4 h-7 w-3/4 rounded-[var(--ws-radius-sm)]" />
          <Skeleton className="ml-4 h-7 w-2/3 rounded-[var(--ws-radius-sm)]" />
          <Skeleton className="h-7 w-3/4 rounded-[var(--ws-radius-sm)]" />
        </div>
      ) : outline.length > 0 ? (
        <div
          className="informatics-tree informatics-outline-tree"
          role="tree"
          aria-label="当前讲义章节大纲"
        >
          {renderTreeNodes(outlineTreeData, {
            expandedKeys: outlineExpandedKeys,
            selectedKeys: activeOutlineKey ? [activeOutlineKey] : [],
            onToggle: (key) => {
              setOutlineExpandedKeys((prev) => {
                if (prev.includes(key)) return prev.filter((it) => it !== key);
                return [...prev, key];
              });
            },
            onSelect: (key) => {
              const page = outlinePageMap.get(key);
              setActiveOutlineKey(key);
              if (page) {
                scrollToPage(page);
              }
            },
          })}
        </div>
      ) : (
        <div className="informatics-outline-empty">
          <span className="informatics-outline-empty-icon" aria-hidden="true">
            <List className="h-4 w-4" />
          </span>
          <p className="informatics-outline-empty-title">
            {!selectedId
              ? "未选择讲义"
              : isUncompiledError
                ? "PDF 暂未编译"
                : "当前讲义暂无目录"}
          </p>
          <p className="informatics-outline-empty-desc">
            {!selectedId
              ? "从文档列表中选择讲义后查看章节大纲"
              : isUncompiledError
                ? "讲义编译生成 PDF 后将自动解析章节大纲并支持页码跳转"
                : "可直接在右侧阅读区浏览全部页面"}
          </p>
        </div>
      )}
    </div>
  );

  const renderLeftContent = (options?: { inDrawer?: boolean }) => (
    <div className="informatics-sidebar-inner">
      <div
        className={`informatics-sidebar-header ${options?.inDrawer ? "informatics-sidebar-header--drawer" : ""}`}
      >
        <div className="informatics-sidebar-brand">
          <span className="informatics-sidebar-icon" aria-hidden="true">
            <BookOpen className="h-3.5 w-3.5" />
          </span>
          <h1 className="informatics-sidebar-title">信息学竞赛</h1>
        </div>
        <span className="informatics-sidebar-count" aria-label={`共 ${items.length} 篇讲义`}>
          {items.length} 篇
        </span>
      </div>

      {renderSearch()}

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="informatics-full-height-tabs"
      >
        <div className="informatics-tabs-wrap">
          <TabsList className="informatics-tabs-list">
            <TabsTrigger value="docs" className="informatics-tabs-trigger">
              <FileText className="h-3.5 w-3.5" />
              <span>文档列表</span>
            </TabsTrigger>
            <TabsTrigger value="outline" className="informatics-tabs-trigger">
              <List className="h-3.5 w-3.5" />
              <span>目录大纲</span>
              {outline.length > 0 ? (
                <span className="informatics-tab-count">{outline.length}</span>
              ) : null}
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="docs" className="informatics-tab-content">
          {renderDocTree()}
        </TabsContent>
        <TabsContent value="outline" className="informatics-tab-content">
          {renderOutline()}
        </TabsContent>
      </Tabs>

      {truncated ? (
        <p className="informatics-truncated-banner">
          目录最多显示 100 篇，还有更多讲义未列出，可使用搜索快速定位。
        </p>
      ) : null}
    </div>
  );

  const renderReader = () => (
    <div
      className="informatics-typst-viewer informatics-pdf-viewer no-copy"
      ref={rightScrollRef}
      style={{ userSelect: "none", WebkitUserSelect: "none" } as React.CSSProperties}
    >
      {pdfLoading || (listLoading && !selectedId) ? (
        <div className="informatics-paper-skeleton" aria-label="正在加载讲义内容">
          <div className="space-y-6">
            <div className="informatics-paper-skeleton-head">
              <Skeleton className="h-3.5 w-24 rounded-[var(--ws-radius-pill)]" />
              <Skeleton className="h-7 w-1/2 rounded-[var(--ws-radius-sm)]" />
              <Skeleton className="h-3.5 w-1/3 rounded-[var(--ws-radius-sm)]" />
            </div>
            <div className="space-y-2.5">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-10/12" />
              <Skeleton className="h-4 w-9/12" />
            </div>
            <Skeleton className="h-32 w-full rounded-[var(--ws-radius-md)]" />
            <div className="space-y-2.5">
              <Skeleton className="h-5 w-1/3 rounded-[var(--ws-radius-sm)]" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-4/5" />
            </div>
          </div>
        </div>
      ) : null}

      {!pdfLoading && pdfError ? (
        isUncompiledError ? (
          <div
            className="informatics-state-panel informatics-state-panel--centered"
            role="status"
            aria-live="polite"
          >
            <img
              src={readerEmptyUrl}
              alt=""
              aria-hidden="true"
              className="informatics-state-illustration"
            />
            <span className="informatics-state-pill informatics-state-pill--warning">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>PDF 暂未编译</span>
            </span>
            <h3 className="informatics-state-title">讲义 PDF 暂未编译</h3>
            <p className="informatics-state-desc">
              该讲义尚未生成可预览的 PDF，请联系管理员在管理端保存并编译后重试。
            </p>
            <div className="informatics-state-actions informatics-state-actions--center">
              <Button
                variant="outline"
                size="sm"
                className="informatics-state-action-btn"
                disabled={pdfRechecking}
                onClick={() => {
                  if (selectedId && !pdfRechecking) {
                    void loadNote(selectedId, Date.now(), { isRecheck: true });
                  }
                }}
              >
                <RotateCcw
                  className={`h-3.5 w-3.5${pdfRechecking ? " informatics-refresh-icon--spinning" : ""}`}
                />
                {pdfRechecking ? "正在检查..." : "重新检查"}
              </Button>
            </div>
            {lastCheckedAt ? (
              <p
                className="informatics-state-checked-note"
                role="status"
                aria-live="polite"
              >
                已于 {lastCheckedAt} 重新检查，PDF 仍未编译
              </p>
            ) : null}
          </div>
        ) : (
          <div
            className="informatics-state-panel informatics-state-panel--error"
            role="alert"
            aria-live="assertive"
          >
            <div className="informatics-state-error-hero">
              <img
                src={readerEmptyUrl}
                alt=""
                aria-hidden="true"
                className="informatics-state-illustration informatics-state-illustration--compact"
              />
              <div className="min-w-0 flex-1">
                <span className="informatics-state-pill informatics-state-pill--error">
                  <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>加载异常</span>
                </span>
                <h3 className="informatics-state-title">文档编译失败</h3>
                <p className="informatics-state-desc">
                  渲染当前讲义时发生错误，以下为详细诊断信息：
                </p>
              </div>
            </div>
            <pre className="informatics-error-pre">{pdfError}</pre>
            <p className="informatics-state-tip">
              提示：通常是缺少图片资源（例如 images/a.png）或导入路径不正确，请在管理端上传资源或修正文档引用。
            </p>
            <div className="informatics-state-actions">
              <Button
                variant="outline"
                size="sm"
                className="informatics-state-action-btn"
                onClick={() => {
                  if (selectedId && !pdfRechecking) {
                    void loadNote(selectedId, Date.now(), { isRecheck: true });
                  }
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重试加载
              </Button>
            </div>
          </div>
        )
      ) : null}

      {!pdfLoading && !listLoading && !pdfError && !selectedId ? (
        <div
          className="informatics-state-panel informatics-state-panel--centered"
          role="status"
          aria-live="polite"
        >
          <img
            src={readerEmptyUrl}
            alt=""
            aria-hidden="true"
            className="informatics-state-illustration"
          />
          {items.length === 0 && hasSearchQuery ? (
            <>
              <h3 className="informatics-state-title">未找到匹配讲义</h3>
              <p className="informatics-state-desc">
                当前搜索「{search.trim()}」没有匹配结果，可清空关键词浏览全部竞赛讲义。
              </p>
              <div className="informatics-state-actions informatics-state-actions--center">
                <Button
                  variant="outline"
                  size="sm"
                  className="informatics-state-action-btn"
                  onClick={() => setSearch("")}
                >
                  清空搜索
                </Button>
              </div>
            </>
          ) : items.length === 0 ? (
            <>
              <h3 className="informatics-state-title">暂无已发布讲义</h3>
              <p className="informatics-state-desc">
                管理员在后台发布信息学竞赛讲义后，将自动展示在此阅读工作区中。
              </p>
            </>
          ) : (
            <>
              <h3 className="informatics-state-title">选择一篇讲义开始阅读</h3>
              <p className="informatics-state-desc">
                从左侧目录树中选择任意分类下的竞赛讲义，即可在此专注阅读。
              </p>
            </>
          )}
        </div>
      ) : null}

      <div
        className={pdfLoading ? "hidden" : "informatics-pdf-stage"}
        data-zoomed={zoom > 100 ? "true" : "false"}
      >
        <PdfCanvasVirtualViewer
          ref={viewerRef}
          data={viewerPdfData}
          scale={pdfScale}
          maxWidth={pdfMaxWidth}
          pagePadding={0}
          pageGap={20}
          rootRef={rightScrollRef}
          onPdfLoaded={handlePdfLoaded}
        />
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <TooltipProvider delayDuration={150}>
        <div className="informatics-page informatics-reader-shell ws-embedded-controls">
          {selectedId ? (
            <div className="flex h-full min-h-0 flex-col bg-[var(--ws-color-surface)]">
              <div className="informatics-mobile-topbar">
                <Button
                  variant="ghost"
                  size="icon"
                  className="informatics-mobile-icon-btn"
                  aria-label="返回文档列表"
                  onClick={() => setSelectedId(null)}
                >
                  <ArrowLeft className="h-4 w-4" />
                </Button>
                <div className="informatics-mobile-heading">
                  <span className="informatics-mobile-title" title={displayTitle}>
                    {displayTitle}
                  </span>
                  {displayCategory ? (
                    <span className="informatics-mobile-crumb" title={displayCategory}>
                      {displayCategory}
                    </span>
                  ) : null}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="informatics-mobile-icon-btn"
                  aria-label="新标签页打开"
                  onClick={handleOpenInNewTab}
                >
                  <ExternalLink className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="informatics-mobile-icon-btn"
                  aria-label="打开目录导航"
                  onClick={() => setMobileDrawerOpen(true)}
                >
                  <Menu className="h-4 w-4" />
                </Button>
              </div>
              <div className="informatics-mobile-content">{renderReader()}</div>

              <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
                <SheetContent
                  side="left"
                  className="informatics-mobile-sheet flex w-[min(86vw,22rem)] flex-col gap-0 p-0 sm:max-w-none"
                >
                  <SheetHeader className="sr-only">
                    <SheetTitle>信息学竞赛导航</SheetTitle>
                    <SheetDescription>选择竞赛讲义文档或跳转章节目录</SheetDescription>
                  </SheetHeader>
                  {renderLeftContent({ inDrawer: true })}
                </SheetContent>
              </Sheet>
            </div>
          ) : (
            <div className="informatics-mobile-list-view flex h-full min-h-0 flex-col">
              {renderLeftContent()}
            </div>
          )}
        </div>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider delayDuration={150}>
      <div className="informatics-page informatics-reader-shell ws-embedded-controls">
        <div className="informatics-workspace">
          <aside className="informatics-sidebar" aria-label="竞赛讲义导航">
            {renderLeftContent()}
          </aside>

          <section className="informatics-main" aria-label="讲义阅读区">
            <header className="informatics-main-header">
              <div className="informatics-main-heading">
                <h2 className="informatics-doc-title" title={displayTitle}>
                  {displayTitle}
                </h2>
                {displayCategory ? (
                  <span className="informatics-category-crumb" title={displayCategory}>
                    <Folder className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{displayCategory}</span>
                  </span>
                ) : null}
              </div>

              <div className="informatics-main-actions">
                {showPageCount || displayUpdatedAt ? (
                  <div className="informatics-doc-meta-group">
                    {showPageCount ? (
                      <span className="informatics-doc-meta">共 {pageCount} 页</span>
                    ) : null}
                    {showPageCount && displayUpdatedAt ? (
                      <span className="informatics-meta-dot" aria-hidden="true">
                        ·
                      </span>
                    ) : null}
                    {displayUpdatedAt ? (
                      <span className="informatics-doc-meta">更新于 {displayUpdatedAt}</span>
                    ) : null}
                  </div>
                ) : null}
                {(showPageCount || displayUpdatedAt) && selectedId ? (
                  <span className="informatics-toolbar-divider" aria-hidden="true" />
                ) : null}
                {selectedId ? (
                  <div className="informatics-toolbar-controls">
                    {rawPdfData && !pdfLoading && !pdfError ? (
                    <div
                      className="informatics-zoom-group"
                      data-zoom-modified={isZoomModified ? "true" : "false"}
                      role="group"
                      aria-label="页面缩放控制"
                    >
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="informatics-zoom-btn"
                            aria-label="缩小页面"
                            disabled={!canZoomOut}
                            onClick={handleZoomOut}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>缩小页面</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="informatics-zoom-value"
                            data-zoom-modified={isZoomModified ? "true" : "false"}
                            aria-label={
                              isZoomModified
                                ? `当前缩放 ${zoom}%，点击重置为 100%`
                                : "当前缩放 100%，点击可重置缩放"
                            }
                            disabled={!rawPdfData || pdfLoading}
                            onClick={() => {
                              if (zoom !== 100) {
                                setZoom(100);
                              }
                            }}
                          >
                            {zoom}%
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {isZoomModified ? "点击重置为 100%" : "点击重置缩放（当前 100%）"}
                        </TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="informatics-zoom-btn"
                            aria-label="放大页面"
                            disabled={!canZoomIn}
                            onClick={handleZoomIn}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>放大页面</TooltipContent>
                      </Tooltip>
                    </div>
                    ) : null}

                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="outline"
                          className="informatics-open-tab-btn"
                          aria-label="新标签页打开"
                          onClick={handleOpenInNewTab}
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          <span className="informatics-open-tab-label">新标签页打开</span>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>新标签页打开</TooltipContent>
                    </Tooltip>
                  </div>
                ) : null}
              </div>
            </header>

            {renderReader()}
          </section>
        </div>
      </div>
    </TooltipProvider>
  );
};

export default InformaticsReaderPage;
