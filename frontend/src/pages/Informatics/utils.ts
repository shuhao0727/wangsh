import type { PublicTypstNoteListItem } from "@services";
import type { User } from "@hooks/useAuth";
import type {
  PdfJsDocumentLike,
  PdfJsOutlineEntryLike,
} from "@components/Pdf/PdfCanvasVirtualViewer";
import type {
  InformaticsFolderNode,
  InformaticsTreeNode,
  NormalizedTocItem,
  PdfOutlineItem,
} from "./types";

function clampLevel(raw: number): 1 | 2 | 3 | 4 {
  if (raw <= 1) return 1;
  if (raw === 2) return 2;
  if (raw === 3) return 3;
  return 4;
}

function parseLeadingNumbers(title: string): [number, number] {
  const m = /^\s*(\d+)(?:\.(\d+))?/.exec(title);
  if (!m) return [999999, 0];
  return [Number(m[1]), m[2] ? Number(m[2]) : 0];
}

export function compareNaturalTitles(a: string, b: string): number {
  const [aMaj, aMin] = parseLeadingNumbers(a);
  const [bMaj, bMin] = parseLeadingNumbers(b);
  if (aMaj !== bMaj) return aMaj - bMaj;
  if (aMin !== bMin) return aMin - bMin;
  return a.localeCompare(b, "zh-Hans-CN");
}

function resolveFolderSegments(note: PublicTypstNoteListItem): string[] {
  const cat = (note.category_path || "").trim();
  if (cat) {
    return cat.split("/").map((s) => s.trim()).filter(Boolean);
  }
  const src = (note.source_path || "").trim().replace(/^chapters\//, "");
  const parts = src.split("/").map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) {
    return parts.slice(0, -1);
  }
  return [];
}

function sortTreeNodes(nodes: InformaticsTreeNode[]): InformaticsTreeNode[] {
  return nodes
    .map((node) =>
      node.type === "folder"
        ? { ...node, children: sortTreeNodes(node.children) }
        : node,
    )
    .sort((a, b) => {
      if (a.type !== b.type) return a.type === "folder" ? -1 : 1;
      const aLabel = a.type === "folder" ? a.name : a.note.title;
      const bLabel = b.type === "folder" ? b.name : b.note.title;
      return compareNaturalTitles(aLabel, bLabel);
    });
}

export function buildDocTree(notes: PublicTypstNoteListItem[]): {
  nodes: InformaticsTreeNode[];
  folderKeys: string[];
} {
  const rootChildren: InformaticsTreeNode[] = [];
  const folderMap = new Map<string, InformaticsFolderNode>();
  const folderKeys: string[] = [];

  for (const note of notes) {
    const segments = resolveFolderSegments(note);
    let currentChildren = rootChildren;
    let prefix = "";
    for (const segment of segments) {
      prefix = prefix ? `${prefix}/${segment}` : segment;
      const key = `dir:${prefix}`;
      let folder = folderMap.get(key);
      if (!folder) {
        folder = { type: "folder", name: segment, key, children: [] };
        folderMap.set(key, folder);
        folderKeys.push(key);
        currentChildren.push(folder);
      }
      currentChildren = folder.children;
    }
    currentChildren.push({
      type: "note",
      key: `note:${note.id}`,
      note,
    });
  }

  return { nodes: sortTreeNodes(rootChildren), folderKeys };
}

function extractHeadingText(item: unknown): string {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return "";
  const rec = item as Record<string, unknown>;
  if (typeof rec.text === "string") return rec.text;
  if (typeof rec.title === "string") return rec.title;
  if (typeof rec.label === "string") return rec.label;
  return "";
}

export function normalizeTocItems(rawToc: unknown[] | undefined): NormalizedTocItem[] {
  const rawList = Array.isArray(rawToc) ? rawToc : [];
  const parsed: Array<{ text: string; rawLevel: number; pageNumber?: number }> = [];
  for (const item of rawList) {
    const text = extractHeadingText(item).trim();
    if (!text) continue;
    const rec = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    const numLevel = Number(rec?.level);
    const rawLevel = Number.isFinite(numLevel) && numLevel >= 1 ? Math.floor(numLevel) : 1;
    const numPage = Number(rec?.pageNumber ?? rec?.page);
    const pageNumber = Number.isFinite(numPage) && numPage >= 1 ? Math.floor(numPage) : undefined;
    parsed.push({ text, rawLevel, pageNumber });
  }
  if (!parsed.length) return [];
  const minLevel = parsed.reduce((min, it) => Math.min(min, it.rawLevel), Infinity);
  return parsed.map((it) => ({
    text: it.text,
    level: clampLevel(it.rawLevel - minLevel + 1),
    pageNumber: it.pageNumber,
  }));
}

async function resolveOutlineDestPage(
  pdfDoc: PdfJsDocumentLike,
  dest: unknown,
): Promise<number | null> {
  if (!dest) return null;
  let resolved: unknown = dest;
  if (typeof dest === "string" && typeof pdfDoc.getDestination === "function") {
    resolved = await pdfDoc.getDestination(dest);
  }
  if (!Array.isArray(resolved) || !resolved.length) return null;
  const pageRef = resolved[0];
  if (typeof pageRef === "number") return pageRef + 1;
  if (pageRef && typeof pdfDoc.getPageIndex === "function") {
    const idx = await pdfDoc.getPageIndex(pageRef);
    if (typeof idx === "number" && idx >= 0) return idx + 1;
  }
  return null;
}

export async function extractPdfOutline(pdfDoc: PdfJsDocumentLike): Promise<PdfOutlineItem[]> {
  if (!pdfDoc || typeof pdfDoc.getOutline !== "function") return [];
  try {
    const outline = await pdfDoc.getOutline();
    if (!Array.isArray(outline) || !outline.length) return [];
    const out: PdfOutlineItem[] = [];
    const walk = async (items: PdfJsOutlineEntryLike[], depth: number) => {
      for (const entry of items) {
        if (!entry) continue;
        const title = String(entry.title || "").trim();
        if (title) {
          try {
            const pageNumber = await resolveOutlineDestPage(pdfDoc, entry.dest);
            if (pageNumber && pageNumber >= 1) {
              out.push({ title, pageNumber, level: clampLevel(depth) });
            }
          } catch {
            // Skip unresolvable outline destination
          }
        }
        if (Array.isArray(entry.items) && entry.items.length) {
          await walk(entry.items, depth + 1);
        }
      }
    };
    await walk(outline, 1);
    return out;
  } catch {
    return [];
  }
}

export function mergeTocWithOutline(
  tocItems: NormalizedTocItem[],
  pdfOutline: PdfOutlineItem[],
): NormalizedTocItem[] {
  // 以真实渲染 PDF 的书签大纲为准，避免编译规范化移除章节标题后在目录栏留下不可跳转的禁用项
  if (pdfOutline.length > 0) {
    const minLevel = pdfOutline.reduce((min, item) => Math.min(min, item.level), Infinity);
    return pdfOutline.map((item) => ({
      text: item.title,
      level: clampLevel(item.level - minLevel + 1),
      pageNumber: item.pageNumber,
    }));
  }
  return tocItems;
}

export function buildWatermarkLabel(user: User | null): string {
  if (!user || user.role_code === "guest") return "";
  const fullName = (user.full_name || "").trim();
  const handle = (user.username || user.student_id || "").trim();
  if (fullName && handle && fullName !== handle) return `${fullName} · ${handle}`;
  return fullName || handle || `UID-${user.id}`;
}
