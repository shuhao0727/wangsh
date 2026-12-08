/**
 * AI 智能体管理 — 连接测试自定义消息弹窗
 */
import type React from "react";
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

interface AgentTestPromptDialogProps {
  target: { id: number; name: string } | null;
  promptInput: string;
  onPromptInputChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (id: number, input: string) => void;
}

export const AgentTestPromptDialog: React.FC<AgentTestPromptDialogProps> = ({
  target,
  promptInput,
  onPromptInputChange,
  onClose,
  onSubmit,
}) => {
  return (
    <Dialog open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>测试智能体连接</DialogTitle>
          <DialogDescription>
            向「{target?.name || ""}」发送一条测试消息，验证模型接口可用性与响应耗时。
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!target) return;
            onSubmit(target.id, promptInput);
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="agent-test-prompt-input">测试消息</Label>
            <Input
              id="agent-test-prompt-input"
              value={promptInput}
              onChange={(e) => onPromptInputChange(e.target.value)}
              placeholder="请输入测试消息"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" size="sm">
              发送测试
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
