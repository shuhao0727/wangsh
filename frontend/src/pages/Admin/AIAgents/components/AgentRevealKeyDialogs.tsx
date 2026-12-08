/**
 * AI 智能体表单 — 验证管理员密码与查看/复制 API 密钥弹窗
 */
import type React from "react";
import { Loader2 } from "lucide-react";
import { copyTextSafe } from "@/lib/clipboard";
import { showMessage } from "@/lib/toast";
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

interface AgentRevealKeyDialogsProps {
  revealVisible: boolean;
  onRevealVisibleChange: (open: boolean) => void;
  adminPassword: string;
  onAdminPasswordChange: (value: string) => void;
  revealLoading: boolean;
  onConfirmReveal: () => void;
  revealedKeyVisible: boolean;
  onRevealedKeyVisibleChange: (open: boolean) => void;
  revealedApiKey: string;
}

export const AgentRevealKeyDialogs: React.FC<AgentRevealKeyDialogsProps> = ({
  revealVisible,
  onRevealVisibleChange,
  adminPassword,
  onAdminPasswordChange,
  revealLoading,
  onConfirmReveal,
  revealedKeyVisible,
  onRevealedKeyVisibleChange,
  revealedApiKey,
}) => {
  return (
    <>
      <Dialog open={revealVisible} onOpenChange={onRevealVisibleChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>验证管理员密码</DialogTitle>
            <DialogDescription>
              请输入当前管理员密码以查看已保存的 API 密钥。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 pt-1">
            <label
              htmlFor="admin-reveal-password"
              className="block text-xs font-medium text-text-secondary"
            >
              管理员密码
            </label>
            <Input
              id="admin-reveal-password"
              type="password"
              value={adminPassword}
              onChange={(e) => onAdminPasswordChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onConfirmReveal();
                }
              }}
              placeholder="请输入管理员密码"
            />
          </div>
          <DialogFooter className="border-t border-[var(--ws-color-border-secondary)] pt-3.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => onRevealVisibleChange(false)}
              disabled={revealLoading}
            >
              取消
            </Button>
            <Button
              type="button"
              onClick={onConfirmReveal}
              disabled={revealLoading}
            >
              {revealLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              确认
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={revealedKeyVisible} onOpenChange={onRevealedKeyVisibleChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>API 密钥</DialogTitle>
            <DialogDescription>
              请谨慎处理敏感信息，避免在公开环境泄露。
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-surface-2)] p-3.5">
            <pre className="m-0 whitespace-pre-wrap break-all font-mono text-xs text-text-base">
              {revealedApiKey}
            </pre>
          </div>
          <DialogFooter className="border-t border-[var(--ws-color-border-secondary)] pt-3.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => onRevealedKeyVisibleChange(false)}
            >
              关闭
            </Button>
            <Button
              type="button"
              onClick={async () => {
                const ok = await copyTextSafe(revealedApiKey);
                if (ok) {
                  showMessage.success("已复制到剪贴板");
                } else {
                  showMessage.error("复制失败");
                }
              }}
            >
              复制
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
