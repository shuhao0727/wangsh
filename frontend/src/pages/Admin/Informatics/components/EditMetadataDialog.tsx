import { useEffect, useState, type FC, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { TypstNoteListItem } from "@services";

export type MetadataSavePayload = {
  title: string;
  category_path: string;
  summary: string;
  published: boolean;
};

type EditMetadataDialogProps = {
  note: TypstNoteListItem | null;
  saving: boolean;
  onClose: () => void;
  onSave: (noteId: number, payload: MetadataSavePayload) => Promise<void>;
};

const EditMetadataDialog: FC<EditMetadataDialogProps> = ({
  note,
  saving,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState("");
  const [categoryPath, setCategoryPath] = useState("");
  const [summary, setSummary] = useState("");
  const [published, setPublished] = useState(false);

  useEffect(() => {
    if (!note) return;
    setTitle(note.title || "");
    setCategoryPath(note.category_path || "");
    setSummary(note.summary || "");
    setPublished(Boolean(note.published));
  }, [note]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!note || !title.trim()) return;
    await onSave(note.id, {
      title: title.trim(),
      category_path: categoryPath.trim(),
      summary: summary.trim(),
      published,
    });
  };

  return (
    <Dialog open={Boolean(note)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>管理讲义元数据</DialogTitle>
          <DialogDescription>
            讲义正文由 GitHub 仓库维护，此处仅更新展示标题、分类路径、摘要与发布状态。
          </DialogDescription>
        </DialogHeader>
        {note?.source_path ? (
          <div className="rounded-sm border border-border-secondary bg-surface-2 px-3 py-2 text-xs text-text-secondary">
            当前讲义关联 GitHub 路径 <span className="font-mono text-text-base">{note.source_path}</span>
            ，后续同步仍可能更新标题、分类或正文内容。
          </div>
        ) : null}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="meta-title">标题</Label>
            <Input
              id="meta-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={200}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="meta-category">分类路径</Label>
            <Input
              id="meta-category"
              value={categoryPath}
              onChange={(e) => setCategoryPath(e.target.value)}
              placeholder="例如：动态规划"
              maxLength={200}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="meta-summary">摘要说明</Label>
            <Textarea
              id="meta-summary"
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="可选：向学生展示的章节概要"
              maxLength={500}
            />
          </div>
          <div className="flex items-center justify-between rounded-sm border border-border-secondary px-3 py-2">
            <Label htmlFor="meta-published" className="cursor-pointer">
              公开发布（前台公开可见）
            </Label>
            <Switch
              id="meta-published"
              checked={published}
              onCheckedChange={setPublished}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              取消
            </Button>
            <Button type="submit" disabled={saving || !title.trim()}>
              {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              保存
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default EditMetadataDialog;
