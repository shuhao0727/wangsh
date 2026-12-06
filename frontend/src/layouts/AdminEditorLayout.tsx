import React from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageTransitionShell } from "@/components/Common/PageTransitionShell";
import { cn } from "@/lib/utils";
import "./AdminLayout.css";

const AdminEditorLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const isArticleEditor = location.pathname.startsWith("/admin/articles/editor");
  const isTypstEditor = location.pathname.startsWith("/admin/informatics/editor");
  const isAssessmentEditor = location.pathname.startsWith("/admin/assessment/editor");
  const isLearningEditor = /^\/admin\/it-technology\/(learning|mindmap)\//.test(location.pathname);
  const isFullscreenEditor = isTypstEditor || isArticleEditor || isLearningEditor;

  const backToList = () => {
    if (isTypstEditor) void navigate("/admin/informatics");
    else if (isAssessmentEditor) void navigate("/admin/assessment");
    else void navigate("/admin/articles");
  };

  const title = (() => {
    if (isTypstEditor) return location.pathname.includes("/new") ? "新建 Typst 笔记" : "编辑 Typst 笔记";
    if (isArticleEditor) return location.pathname.includes("/new") ? "新建文章" : "编辑文章";
    if (isAssessmentEditor) return location.pathname.includes("/new") ? "新建测评" : "编辑测评";
    return "编辑";
  })();

  return (
    <div className="admin-editor-layout ws-embedded-controls">
      {!isLearningEditor && <header className="admin-editor-bar">
        <div className="flex min-w-0 items-center gap-2.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={backToList}
            className="shrink-0 gap-1.5 text-text-secondary hover:text-text-base"
          >
            <ArrowLeft className="h-4 w-4" />
            返回列表
          </Button>
          <span aria-hidden="true" className="h-4 w-px shrink-0 bg-[var(--ws-color-border-secondary)]" />
          <h1>
            {title}
          </h1>
        </div>
      </header>}
      <main
        className={cn(
          "flex min-h-0 flex-1 flex-col",
          isFullscreenEditor ? "overflow-hidden p-0" : "overflow-y-auto p-4 sm:p-6"
        )}
      >
        <div
          className={cn(
            "w-full",
            isFullscreenEditor ? "flex min-h-0 flex-1 flex-col" : "mx-auto max-w-[100rem]"
          )}
        >
          <PageTransitionShell key={location.pathname} variant="slide-up">
            <Outlet />
          </PageTransitionShell>
        </div>
      </main>
    </div>
  );
};

export default AdminEditorLayout;
