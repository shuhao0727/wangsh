import React from 'react';
import { Button } from '@/components/ui/button';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Home } from 'lucide-react';

const NotFoundPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const currentPath = location.pathname;

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/home');
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--ws-color-bg)] px-6 py-12">
      <section
        aria-labelledby="not-found-title"
        className="w-full max-w-[440px] text-center"
      >
        <div className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--ws-color-text-secondary)]">
          <span
            aria-hidden="true"
            className="grid h-7 w-7 place-content-center rounded-[var(--ws-radius-sm)] bg-[var(--ws-color-primary)] text-xs font-bold text-[var(--ws-color-surface)]"
          >
            W
          </span>
          <span>WangSh 平台</span>
        </div>

        <p className="mt-6 font-mono text-6xl font-semibold leading-none tracking-tight tabular-nums text-[var(--ws-color-primary)]">
          404
        </p>

        <div
          aria-hidden="true"
          className="mx-auto my-5 h-px w-12 bg-[var(--ws-color-border)]"
        />

        <h1
          id="not-found-title"
          className="text-xl font-semibold tracking-tight text-[var(--ws-color-text)]"
        >
          页面不存在
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-[var(--ws-color-text-secondary)]">
          你访问的链接可能已更名、移除或暂时不可用，请检查地址或返回首页继续浏览。
        </p>

        {currentPath && currentPath !== '/' ? (
          <p
            className="mt-4 inline-block max-w-full truncate rounded-[var(--ws-radius-sm)] border border-[var(--ws-color-border-secondary)] bg-[var(--ws-color-surface)] px-3 py-1 font-mono text-xs text-[var(--ws-color-text-tertiary)]"
            title={currentPath}
          >
            {currentPath}
          </p>
        ) : null}

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Button
            size="lg"
            className="min-w-[132px] text-sm font-medium"
            onClick={() => navigate('/home')}
          >
            <Home />
            返回首页
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="min-w-[132px] text-sm font-medium"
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
