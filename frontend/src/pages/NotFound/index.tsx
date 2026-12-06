import React from "react";
import { Button } from "@/components/ui/button";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, Home } from "lucide-react";
import { LostFawnIllustration } from "@/features/woodland/WoodlandIllustrations";

const NotFoundPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const currentPath = location.pathname;

  const handleBack = () => {
    if (window.history.length > 1) {
      void navigate(-1);
    } else {
      void navigate("/home");
    }
  };

  return (
    <main
      className="flex min-h-dvh items-center justify-center px-6 py-12"
      style={{ background: "var(--ws-dawn-stage-bg)" }}
    >
      <section
        aria-labelledby="not-found-title"
        className="w-full max-w-md rounded-[var(--ws-radius-xl)] border border-[var(--ws-dawn-glass-border)] bg-[var(--ws-dawn-glass-strong)] px-8 py-10 text-center shadow-lg backdrop-blur-md"
      >
        <div className="inline-flex items-center gap-2 text-sm font-semibold text-text-secondary">
          <span
            aria-hidden="true"
            className="grid h-7 w-7 place-content-center rounded-[var(--ws-radius-sm)] bg-primary text-xs font-bold text-primary-foreground"
          >
            W
          </span>
          <span>WangSh 平台</span>
        </div>

        <div className="mt-5 flex justify-center">
          <LostFawnIllustration className="h-28 w-28" />
        </div>

        <p className="mt-3 font-mono text-5xl font-semibold leading-none tracking-tight tabular-nums text-primary">
          404
        </p>

        <div
          aria-hidden="true"
          className="mx-auto my-4 h-px w-12 bg-[var(--ws-color-border)]"
        />

        <h1
          id="not-found-title"
          className="text-xl font-semibold tracking-tight text-text-base"
        >
          页面不存在
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-text-secondary">
          小鹿在林间也没找到这个地址，请检查链接或返回首页继续学习。
        </p>

        {currentPath && currentPath !== "/" ? (
          <p
            className="mt-4 inline-block max-w-full truncate rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-surface px-3 py-1 font-mono text-xs text-text-tertiary"
            title={currentPath}
          >
            {currentPath}
          </p>
        ) : null}

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Button
            size="lg"
            className="min-w-32 text-sm font-medium"
            onClick={() => void navigate("/home")}
          >
            <Home />
            返回首页
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="min-w-32 text-sm font-medium"
            onClick={handleBack}
          >
            <ArrowLeft />
            返回上一页
          </Button>
        </div>
      </section>
    </main>
  );
};

export default NotFoundPage;
