import { showMessage } from "@/lib/toast";
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import ArticleEditForm from "./EditForm";
import { articleApi, categoryApi } from "@services";
import type { ArticleWithRelations } from "@services";

const ArticleEditorPage: React.FC = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [article, setArticle] = useState<ArticleWithRelations | null>(null);
  const [categories, setCategories] = useState<any[]>([]);

  const isCreateMode = !id || id === "new";

  const loadArticle = useCallback(async (articleId: number) => {
    try {
      setLoading(true);
      setLoadError(null);
      const response = await articleApi.getArticle(articleId);
      setArticle(response.data);
    } catch {
      const msg = "加载文章失败，请检查网络或确认文章是否存在";
      setLoadError(msg);
      showMessage.error("加载文章失败");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const response = await categoryApi.listCategories({ page: 1, size: 200 });
      const categoriesData = response.data?.categories || [];
      setCategories(categoriesData);
    } catch {
      setCategories([]);
    }
  }, []);

  useEffect(() => {
    void loadCategories();
    if (isCreateMode) {
      setArticle(null);
      setLoadError(null);
      setLoading(false);
      return;
    }
    const articleId = parseInt(String(id), 10);
    if (!Number.isFinite(articleId)) {
      setLoadError("文章 ID 格式错误，无法加载编辑内容");
      setLoading(false);
      showMessage.error("文章ID格式错误");
      return;
    }
    void loadArticle(articleId);
  }, [id, isCreateMode, loadArticle, loadCategories]);

  const handleSaveSuccess = () => {
    void navigate("/admin/articles");
  };

  const handleCancel = () => {
    void navigate("/admin/articles");
  };

  const handleRetry = () => {
    const articleId = parseInt(String(id), 10);
    if (Number.isFinite(articleId)) {
      void loadArticle(articleId);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-1 min-h-0 w-full flex-col items-center justify-center gap-2.5 bg-surface text-sm text-text-secondary">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <span>正在加载文章编辑器…</span>
      </div>
    );
  }

  if (loadError) {
    const canRetry = !isCreateMode && Number.isFinite(parseInt(String(id), 10));
    return (
      <div className="flex flex-1 min-h-0 w-full items-center justify-center bg-[var(--ws-color-workspace-muted)] p-6">
        <div className="w-full max-w-md rounded-lg border border-border bg-surface p-6">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[color-mix(in_srgb,var(--ws-color-error)_20%,transparent)] bg-error-soft text-destructive">
              <AlertCircle className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-text-base">无法打开文章</h2>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">{loadError}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {canRetry ? (
                  <Button type="button" size="sm" onClick={handleRetry} className="gap-1.5">
                    <RefreshCw className="h-3.5 w-3.5" />
                    重新加载
                  </Button>
                ) : null}
                <Button type="button" size="sm" variant="outline" onClick={handleCancel} className="gap-1.5">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  返回文章列表
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-h-0 w-full flex-col overflow-hidden">
      <ArticleEditForm
        article={article}
        categories={categories}
        isCreateMode={isCreateMode}
        layout="editor"
        onSave={handleSaveSuccess}
        onCancel={handleCancel}
      />
    </div>
  );
};

export default ArticleEditorPage;
