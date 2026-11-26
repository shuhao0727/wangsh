/**
 * 完整思维导图编辑器 — 嵌入官方 simple-mind-map Demo
 * 数据通过 localStorage 注入，保存时读取同源 iframe 暴露的运行时方法。
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { showMessage } from "@/lib/toast";
import {
  isMindmapEditorRuntimeAvailable,
  MINDMAP_EDITOR_UNAVAILABLE_MESSAGE,
} from "@/lib/mindmapRuntime";
import { ArrowLeft, Save, ExternalLink } from "lucide-react";
import MindMapViewer from "@/features/it-technology/learning/MindMapViewer";
import {
  markdownToMindMapData,
  mindMapDataToMarkdown,
  type MindMapNode,
} from "@/features/it-technology/learning/mindMapData";

interface MindMapRuntimeWindow extends Window {
  takeOverAppMethods?: {
    getMindMapData?: () => MindMapNode | { root?: MindMapNode } | null;
  };
}

function readRuntimeRoot(frameWindow: Window | null): MindMapNode | null {
  const runtime = frameWindow as MindMapRuntimeWindow | null;
  const payload = runtime?.takeOverAppMethods?.getMindMapData?.();
  if (!payload) return null;
  const root = ("root" in payload ? payload.root : payload) as MindMapNode | undefined;
  return root?.data && Array.isArray(root.children) ? root : null;
}

interface Props {
  mindmapId?: number; initialTitle?: string; initialMarkdown?: string;
  onBack?: () => void; onSaved?: () => void;
}

const LS_KEY = "_wangsh_mindmap_data";
const TOKEN_KEY = "ws_access_token";

function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
}

const MindMapEditorLib: React.FC<Props> = ({ mindmapId, initialTitle, initialMarkdown, onBack, onSaved }) => {
  const runtimeAvailable = isMindmapEditorRuntimeAvailable();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [title, setTitle] = useState(initialTitle || "未命名导图");
  const [saving, setSaving] = useState(false);
  // 用 ref 避免 stale closure
  const titleRef = useRef(title);
  titleRef.current = title;
  const mindmapIdRef = useRef(mindmapId);
  mindmapIdRef.current = mindmapId;
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  // 通过 localStorage 把初始数据传给 iframe
  useEffect(() => {
    if (!runtimeAvailable) return;
    const rootText = initialTitle || "中心主题";
    const md = initialMarkdown || `# ${rootText}`;
    const tree = markdownToMindMapData(md, rootText);
    const demoData = {
      root: tree,
      theme: { template: "classic4", config: {} },
      layout: "logicalStructure",
      config: {},
      view: null,
    };
    try { localStorage.setItem(LS_KEY, JSON.stringify(demoData)); } catch {}
  }, [initialTitle, initialMarkdown, runtimeAvailable]);

  const handleSaveData = useCallback(async (data: MindMapNode, silent = false) => {
    const id = mindmapIdRef.current;
    const currentTitle = titleRef.current;
    if (!data || id == null) return;
    if (!silent) setSaving(true);
    try {
      const md = mindMapDataToMarkdown(data);
      const token = getToken();
      const headers: Record<string,string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/v1/learning/mindmaps/${id}`, {
        method: "PUT", headers, credentials: "include",
        body: JSON.stringify({ title: currentTitle, content: { markdown: md } }),
      });
      if (res.ok) {
        if (!silent) showMessage.success("导图已保存");
        // 只有手动保存才触发 onSaved（不静默保存）
        if (!silent) onSavedRef.current?.();
      } else {
        if (res.status === 401) showMessage.error("未登录，请先登录后再保存");
        else showMessage.error(`保存失败 (${res.status})`);
      }
    } catch {
      showMessage.error("网络错误，保存失败");
    }
    if (!silent) setSaving(false);
  }, []);

  const handleSave = useCallback(() => {
    try {
      const root = readRuntimeRoot(iframeRef.current?.contentWindow ?? null);
      if (root) {
        void handleSaveData(root);
        return;
      }
      showMessage.error("导图尚未加载完成，请稍后再试");
    } catch {
      showMessage.error("无法读取导图数据，请重新打开编辑器");
    }
  }, [handleSaveData]);

  // Ctrl+S
  useEffect(() => {
    if (!runtimeAvailable) return;
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); handleSave(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [runtimeAvailable, handleSave]);

  if (!runtimeAvailable) {
    return (
      <div className="fixed inset-0 z-[var(--ws-z-modal)] flex flex-col bg-surface">
        <div className="flex shrink-0 items-center gap-2 border-b border-[var(--ws-color-border-secondary)] bg-surface px-3 py-1.5">
          <Button variant="ghost" size="sm" onClick={onBack} className="h-[var(--ws-control-height-sm)] gap-1 text-xs text-text-secondary hover:text-text-base">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            返回
          </Button>
          <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" />
          <span className="min-w-0 truncate text-sm font-medium text-text-base">{title}</span>
        </div>
        <div className="border-b border-[var(--ws-color-border-secondary)] bg-warning-soft px-4 py-3 text-sm text-warning">
          {MINDMAP_EDITOR_UNAVAILABLE_MESSAGE}
        </div>
        <div className="min-h-0 flex-1 p-4">
          <MindMapViewer markdown={initialMarkdown || `# ${title}`} />
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[var(--ws-z-modal)] flex flex-col bg-surface">
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--ws-color-border-secondary)] bg-surface px-3 py-1.5">
        <Button variant="ghost" size="sm" onClick={onBack} className="h-[var(--ws-control-height-sm)] gap-1 text-xs text-text-secondary hover:text-text-base">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          返回
        </Button>
        <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" />
        <Input
          aria-label="思维导图标题"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="h-[var(--ws-control-height-sm)] w-52 border-[var(--ws-color-border-secondary)] bg-surface-2 px-2.5 text-sm font-medium text-text-base focus-visible:bg-surface"
        />
        <span className="hidden text-xs text-text-tertiary sm:inline">Ctrl+S 保存</span>
        <div className="ml-auto flex items-center gap-1.5">
          <Button asChild size="sm" variant="outline" className="h-[var(--ws-control-height-sm)] gap-1 text-xs">
            <a href="/mindmap-demo/index.html" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              新窗口
            </a>
          </Button>
          <Button
            size="sm"
            onClick={handleSave}
            disabled={saving}
            className="h-[var(--ws-control-height-sm)] gap-1 text-xs"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? "保存中..." : "保存"}
          </Button>
        </div>
      </div>
      <iframe
        ref={iframeRef}
        src="/mindmap-demo/index.html"
        className="min-h-0 flex-1 w-full border-0"
        title="思维导图编辑器"
      />
    </div>
  );
};

export default MindMapEditorLib;
