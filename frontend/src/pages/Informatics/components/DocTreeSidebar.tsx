import { useEffect, useMemo, useState, type FC, type ReactNode } from "react";
import {
  BookOpen,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  RotateCw,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { PublicTypstNoteListItem } from "@services";
import type { InformaticsFolderNode, InformaticsTreeNode } from "../types";

type DocTreeSidebarProps = {
  open: boolean;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  treeNodes: InformaticsTreeNode[];
  notesCount: number;
  selectedNoteId: number | null;
  onSelectNote: (noteId: number) => void;
  loading: boolean;
  listError?: boolean;
  onRetryList?: () => void;
};

function findAncestorFolderKeys(
  nodes: InformaticsTreeNode[],
  targetId: number,
  trail: string[] = [],
): string[] {
  for (const node of nodes) {
    if (node.type === "note") {
      if (node.note.id === targetId) return trail;
    } else {
      const found = findAncestorFolderKeys(node.children, targetId, [...trail, node.key]);
      if (found.length) return found;
    }
  }
  return [];
}

function collectAllFolderKeys(nodes: InformaticsTreeNode[], out: Set<string> = new Set()): Set<string> {
  for (const node of nodes) {
    if (node.type === "folder") {
      out.add(node.key);
      collectAllFolderKeys(node.children, out);
    }
  }
  return out;
}

function countNotesInNode(node: InformaticsTreeNode): number {
  if (node.type === "note") return 1;
  return node.children.reduce((total, child) => total + countNotesInNode(child), 0);
}

const DocTreeSidebar: FC<DocTreeSidebarProps> = ({
  open,
  searchQuery,
  onSearchChange,
  treeNodes,
  notesCount,
  selectedNoteId,
  onSelectNote,
  loading,
  listError = false,
  onRetryList,
}) => {
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
  const isSearching = searchQuery.trim().length > 0;

  useEffect(() => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      for (const node of treeNodes) {
        if (node.type === "folder") next.add(node.key);
      }
      if (selectedNoteId != null) {
        for (const k of findAncestorFolderKeys(treeNodes, selectedNoteId)) {
          next.add(k);
        }
      }
      return next;
    });
  }, [treeNodes, selectedNoteId]);

  const effectiveExpanded = isSearching ? collectAllFolderKeys(treeNodes) : expandedFolders;

  const activeBranchKeys = useMemo(
    () => new Set(selectedNoteId != null ? findAncestorFolderKeys(treeNodes, selectedNoteId) : []),
    [selectedNoteId, treeNodes],
  );

  const toggleFolder = (key: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const renderFolder = (folder: InformaticsFolderNode, depth: number) => {
    const isExpanded = effectiveExpanded.has(folder.key);
    const isActiveBranch = activeBranchKeys.has(folder.key);
    const count = countNotesInNode(folder);
    return (
      <div key={folder.key} className="informatics-tree-branch">
        <button
          type="button"
          className="informatics-tree-row informatics-tree-row--folder"
          data-depth={depth}
          data-active-branch={isActiveBranch ? "true" : undefined}
          onClick={() => toggleFolder(folder.key)}
          aria-expanded={isExpanded}
        >
          <span className="informatics-tree-switcher" aria-hidden="true">
            <ChevronRight
              className={`informatics-tree-chevron h-3.5 w-3.5${isExpanded ? " informatics-tree-chevron--open" : ""}`}
            />
          </span>
          <span className="informatics-tree-icon" aria-hidden="true">
            {isExpanded ? (
              <FolderOpen className="h-3.5 w-3.5" />
            ) : (
              <Folder className="h-3.5 w-3.5" />
            )}
          </span>
          <span className="informatics-folder-label">
            <span className="informatics-folder-name">{folder.name}</span>
            <span className="informatics-folder-count">{count}</span>
          </span>
        </button>
        {isExpanded ? (
          <div className="informatics-tree-children">
            {folder.children.map((child) => renderNode(child, depth + 1))}
          </div>
        ) : null}
      </div>
    );
  };

  const renderNoteItem = (note: PublicTypstNoteListItem) => {
    const active = note.id === selectedNoteId;
    const ready = note.pdf_ready !== false;
    return (
      <button
        key={`note-${note.id}`}
        type="button"
        className={`informatics-tree-row informatics-tree-row--leaf${active ? " informatics-tree-row-selected" : ""}`}
        onClick={() => onSelectNote(note.id)}
        aria-current={active ? "page" : undefined}
        title={note.title}
      >
        <span className="informatics-tree-icon" aria-hidden="true">
          <FileText className="h-3.5 w-3.5" />
        </span>
        <span className="informatics-note-title">{note.title}</span>
        {!ready ? (
          <span
            className="informatics-ready-dot is-pending"
            title="待管理员编译"
            aria-label="待管理员编译"
          />
        ) : null}
      </button>
    );
  };

  const renderNode = (node: InformaticsTreeNode, depth = 0): ReactNode => {
    if (node.type === "folder") return renderFolder(node, depth);
    return renderNoteItem(node.note);
  };

  const sidebarBody = (
    <div className="informatics-sidebar-inner">
      <div className="informatics-sidebar-head">
        <div className="informatics-sidebar-brand">
          <span className="informatics-sidebar-icon" aria-hidden="true">
            <BookOpen className="h-4 w-4" />
          </span>
          <h2 className="informatics-sidebar-title">信息学竞赛</h2>
        </div>
        <span className="informatics-sidebar-count">{notesCount} 篇</span>
      </div>

      <div className="informatics-sidebar-search">
        <div className="informatics-search-box">
          <Search className="informatics-search-icon" aria-hidden="true" />
          <Input
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="搜索讲义标题或分类…"
            aria-label="搜索信息学讲义"
            className={`informatics-search-input${searchQuery ? " informatics-search-input--has-value" : ""}`}
          />
          {searchQuery ? (
            <button
              type="button"
              className="informatics-search-clear"
              onClick={() => onSearchChange("")}
              aria-label="清空搜索"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="informatics-refresh-btn"
          onClick={() => onRetryList?.()}
          disabled={loading}
          aria-label="刷新讲义列表"
          title="刷新讲义列表"
        >
          <RotateCw
            className={`informatics-refresh-icon${loading ? " informatics-refresh-icon--spinning" : ""}`}
          />
        </Button>
      </div>

      <div className="informatics-tree-scroll">
        {loading && treeNodes.length === 0 ? (
          <div className="space-y-2 p-2">
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-7 w-5/6" />
            <Skeleton className="h-7 w-4/5" />
            <Skeleton className="h-7 w-full" />
          </div>
        ) : treeNodes.length === 0 ? (
          <div className="informatics-tree-empty">
            {listError ? (
              <div className="space-y-2">
                <p>讲义列表加载失败</p>
                {onRetryList ? (
                  <Button type="button" variant="outline" size="sm" onClick={onRetryList}>
                    重新加载
                  </Button>
                ) : null}
              </div>
            ) : isSearching ? (
              "没有匹配的讲义内容"
            ) : (
              "暂无已发布讲义"
            )}
          </div>
        ) : (
          <>
            {listError ? (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-sm border border-border-secondary bg-surface-2 px-2.5 py-1.5 text-xs text-text-secondary">
                <span>列表刷新失败</span>
                {onRetryList ? (
                  <Button type="button" variant="outline" size="sm" onClick={onRetryList}>
                    重新加载
                  </Button>
                ) : null}
              </div>
            ) : null}
            <nav aria-label="信息学讲义树" className="informatics-tree">
              {treeNodes.map((n) => renderNode(n, 0))}
            </nav>
          </>
        )}
      </div>
    </div>
  );

  return (
    <aside
      className={`informatics-sidebar${open ? "" : " is-collapsed"}`}
      aria-label="讲义导航侧边栏"
      aria-hidden={!open}
    >
      {sidebarBody}
    </aside>
  );
};

export default DocTreeSidebar;
