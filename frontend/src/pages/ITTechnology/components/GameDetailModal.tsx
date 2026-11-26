/**
 * GameDetailModal — 游戏详情弹窗
 * 展示游戏简介、结构化文件元信息、SHA-256 校验码一键复制及下载入口（需登录）
 * 同时被前台游戏资源库与后台游戏管理页复用
 */

import React, { useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import {
  Brain,
  Calendar,
  Check,
  Clock,
  Compass,
  Copy,
  Download,
  FileArchive,
  Gamepad2,
  Gauge,
  HardDrive,
  Layers,
  Loader2,
  Puzzle,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { showMessage } from "@/lib/toast";
import useAuth from "@hooks/useAuth";
import { useITGameDownload } from "@hooks/queries/useITGamesQuery";
import { gamesApi } from "@services/it/games";
import type { GameResource } from "@services/it/games";
import "../GamesRepo.css";

type GameCategoryTone =
  | "indigo"
  | "violet"
  | "primary"
  | "info"
  | "warning"
  | "success"
  | "neutral";

const CATEGORY_TONE_MAP: Record<string, GameCategoryTone> = {
  "益智": "indigo",
  "动作": "warning",
  "冒险": "violet",
  "模拟": "info",
  "策略": "primary",
  "竞速": "success",
  "工具": "primary",
  "其它": "neutral",
};

const CATEGORY_ICON_MAP: Record<
  string,
  React.ComponentType<{ className?: string }>
> = {
  "益智": Puzzle,
  "动作": Zap,
  "冒险": Compass,
  "模拟": Layers,
  "策略": Brain,
  "竞速": Gauge,
  "工具": Wrench,
  "其它": Gamepad2,
};

const FALLBACK_TONES: readonly GameCategoryTone[] = [
  "indigo",
  "violet",
  "primary",
  "info",
  "warning",
  "success",
];

const getCategoryTone = (name: string): GameCategoryTone => {
  const preset = CATEGORY_TONE_MAP[name];
  if (preset) return preset;
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_TONES[hash % FALLBACK_TONES.length];
};

interface Props {
  open: boolean;
  onClose: () => void;
  game: GameResource | null;
}

/** 格式化文件大小 */
const fmtSize = (bytes: number): string => {
  if (bytes === 0) return "未知";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
};

/** 截断展示 SHA-256 校验码（保留首尾辨识段） */
const formatSha256 = (hash: string): string => {
  if (hash.length <= 24) return hash;
  return `${hash.slice(0, 12)}…${hash.slice(-10)}`;
};

/** 提取文件名扩展名用于轻量格式标识 */
const getFileExtension = (filename: string): string | null => {
  const trimmed = filename.trim();
  const dotIndex = trimmed.lastIndexOf(".");
  if (dotIndex <= 0 || dotIndex === trimmed.length - 1) return null;
  const ext = trimmed.slice(dotIndex + 1).toUpperCase();
  return ext.length <= 8 ? ext : null;
};

/** 格式化时间戳 */
const formatTimestamp = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const parsed = dayjs(iso);
  return parsed.isValid() ? parsed.format("YYYY-MM-DD HH:mm") : "—";
};

export const GameDetailModal: React.FC<Props> = ({ open, onClose, game }) => {
  const auth = useAuth();
  const downloadGame = useITGameDownload();

  // 本地态：保存最新游戏详情，初始值随 prop 同步
  // prop game 由父组件控制，子组件不能直接改，故用 localState 镜像
  const [localGame, setLocalGame] = useState<GameResource | null>(game);
  const [copiedSha, setCopiedSha] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  // prop game 变化时（如打开新游戏）同步到本地态并重置复制提示
  useEffect(() => {
    setLocalGame(game);
    setCopiedSha(false);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [game, open]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!localGame) return null;

  const isLoggedIn = auth.isLoggedIn?.() ?? false;
  const tone = getCategoryTone(localGame.category);
  const CategoryIcon = CATEGORY_ICON_MAP[localGame.category] ?? Gamepad2;
  const fileExt = getFileExtension(localGame.filename);
  const hasDescription = Boolean(localGame.description?.trim());
  const updatedSource = localGame.updated_at || localGame.created_at;
  const hasUpdatedRow = Boolean(updatedSource);
  const hasCreatedRow = Boolean(localGame.created_at);

  const handleDownload = async () => {
    if (!isLoggedIn) {
      // 跳转到登录页
      window.location.href = "/login";
      return;
    }
    try {
      const blob = await downloadGame.mutateAsync(localGame.id);
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = localGame.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);

      // 下载成功后重新获取详情，刷新下载计数
      try {
        const latest = await gamesApi.get(localGame.id);
        setLocalGame(latest);
      } catch (err) {
        // 详情刷新失败不影响已成功的下载，静默处理
        console.warn("刷新游戏详情失败：", err);
      }
    } catch {
      showMessage.error("下载失败，请确认已登录并有下载权限");
    }
  };

  const handleCopySha = async () => {
    if (!localGame.file_sha256) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(localGame.file_sha256);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = localGame.file_sha256;
        textarea.setAttribute("readonly", "true");
        textarea.className = "sr-only";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        textarea.remove();
      }
      setCopiedSha(true);
      showMessage.success("已复制 SHA-256 校验码");
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedSha(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      showMessage.error("复制失败，请手动复制");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="it-game-modal flex flex-col gap-0 overflow-hidden p-0 sm:max-w-[33.5rem]">
        {/* 顶部图标 + 标题 + 分类与格式徽标 */}
        <DialogHeader className="it-game-modal-header">
          <div className="it-game-modal-title-row">
            <span
              className="it-game-modal-icon it-game-tone"
              data-tone={tone}
              aria-hidden="true"
            >
              <CategoryIcon className="it-game-modal-icon-glyph" />
            </span>
            <div className="it-game-modal-heading">
              <DialogTitle className="it-game-modal-title">
                {localGame.title}
              </DialogTitle>
              <div className="it-game-modal-badges">
                <span
                  className="it-game-cat-badge it-game-tone"
                  data-tone={tone}
                >
                  <span className="it-game-cat-dot" aria-hidden="true" />
                  <span>{localGame.category}</span>
                </span>
                {fileExt ? (
                  <span className="it-game-ext-badge">{fileExt}</span>
                ) : null}
              </div>
            </div>
          </div>
        </DialogHeader>

        {/* 中部可滚动内容区：简介 + 结构化文件元信息网格 + 未登录引导 */}
        <div className="it-game-modal-body">
          <section className="it-game-modal-section" aria-label="资源简介">
            <DialogDescription
              className={
                hasDescription
                  ? "it-game-modal-desc"
                  : "it-game-modal-desc it-game-modal-desc--empty"
              }
            >
              {hasDescription ? localGame.description : "暂无简介"}
            </DialogDescription>
          </section>

          <section
            className="it-game-meta-panel"
            aria-label="文件元信息"
          >
            <dl className="it-game-meta-dl">
              <div className="it-game-meta-grid">
                <div className="it-game-meta-cell">
                  <dt className="it-game-meta-label">
                    <HardDrive
                      className="it-game-meta-label-icon"
                      aria-hidden="true"
                    />
                    <span>文件大小</span>
                  </dt>
                  <dd className="it-game-meta-metric">
                    {fmtSize(localGame.file_size)}
                  </dd>
                </div>

                <div className="it-game-meta-cell">
                  <dt className="it-game-meta-label">
                    <Download
                      className="it-game-meta-label-icon"
                      aria-hidden="true"
                    />
                    <span>下载次数</span>
                  </dt>
                  <dd className="it-game-meta-metric">
                    {localGame.download_count} 次下载
                  </dd>
                </div>

                {hasUpdatedRow ? (
                  <div
                    className={
                      hasCreatedRow
                        ? "it-game-meta-cell"
                        : "it-game-meta-cell it-game-meta-cell--full"
                    }
                  >
                    <dt className="it-game-meta-label">
                      <Clock
                        className="it-game-meta-label-icon"
                        aria-hidden="true"
                      />
                      <span>更新日期</span>
                    </dt>
                    <dd className="it-game-meta-metric">
                      {formatTimestamp(updatedSource)}
                    </dd>
                  </div>
                ) : null}

                {hasCreatedRow ? (
                  <div className="it-game-meta-cell">
                    <dt className="it-game-meta-label">
                      <Calendar
                        className="it-game-meta-label-icon"
                        aria-hidden="true"
                      />
                      <span>上传时间</span>
                    </dt>
                    <dd className="it-game-meta-metric">
                      {formatTimestamp(localGame.created_at)}
                    </dd>
                  </div>
                ) : null}
              </div>

              <div className="it-game-meta-row">
                <dt className="it-game-meta-label">
                  <FileArchive
                    className="it-game-meta-label-icon"
                    aria-hidden="true"
                  />
                  <span>文件名</span>
                </dt>
                <dd className="it-game-meta-value it-game-meta-filename">
                  {localGame.filename}
                </dd>
              </div>

              {localGame.file_sha256 ? (
                <div className="it-game-meta-row">
                  <dt className="it-game-meta-label">
                    <ShieldCheck
                      className="it-game-meta-label-icon"
                      aria-hidden="true"
                    />
                    <span>SHA-256 校验码</span>
                  </dt>
                  <dd className="it-game-meta-value">
                    <div className="it-game-meta-sha">
                      <code
                        className="it-game-meta-sha-code"
                        title={localGame.file_sha256}
                      >
                        {formatSha256(localGame.file_sha256)}
                      </code>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={
                          copiedSha
                            ? "it-game-sha-copy-btn it-game-sha-copy-btn--copied"
                            : "it-game-sha-copy-btn"
                        }
                        onClick={() => void handleCopySha()}
                        aria-label="复制 SHA-256 校验码"
                      >
                        {copiedSha ? (
                          <Check aria-hidden="true" />
                        ) : (
                          <Copy aria-hidden="true" />
                        )}
                        <span aria-live="polite">
                          {copiedSha ? "已复制" : "复制"}
                        </span>
                      </Button>
                    </div>
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>

          {/* 未登录提示引导 */}
          {!isLoggedIn ? (
            <div className="it-game-auth-notice" role="note">
              <ShieldAlert
                className="it-game-auth-notice-icon"
                aria-hidden="true"
              />
              <div className="it-game-auth-notice-text">
                <p className="it-game-auth-notice-title">下载需要登录账号</p>
                <p className="it-game-auth-notice-sub">
                  请先登录学习账号后再下载安装包文件，登录后即可直接获取资源。
                </p>
              </div>
            </div>
          ) : null}
        </div>

        {/* 底部操作区 */}
        <DialogFooter className="it-game-modal-footer sm:flex-row sm:items-center sm:justify-between">
          <span className="it-game-modal-footer-meta">
            {isLoggedIn
              ? `安装包 · ${fmtSize(localGame.file_size)}`
              : "登录账号后即可下载"}
          </span>
          <div className="it-game-modal-footer-actions">
            <Button type="button" variant="outline" onClick={onClose}>
              关闭
            </Button>
            <Button
              type="button"
              onClick={() => void handleDownload()}
              disabled={downloadGame.isPending}
            >
              {downloadGame.isPending ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <Download aria-hidden="true" />
              )}
              {downloadGame.isPending
                ? "下载中..."
                : isLoggedIn
                  ? "下载"
                  : "去登录"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
