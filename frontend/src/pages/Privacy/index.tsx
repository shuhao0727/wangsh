import React from "react";
import { ArrowLeft, Info, ShieldCheck, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import PrivacyConsentPanel from "@/components/PrivacyConsentPanel";
import useAuth from "@hooks/useAuth";

const PrivacyPage: React.FC = () => {
  const navigate = useNavigate();
  const auth = useAuth();
  const displayName = auth.getDisplayName();

  return (
    <div className="mx-auto w-full max-w-[59rem] py-[var(--ws-space-1)] sm:pt-[var(--ws-space-4)] sm:pb-[var(--ws-space-5)] lg:pt-[var(--ws-space-5)]">
      <article
        aria-labelledby="privacy-page-title"
        className="overflow-hidden rounded-[var(--ws-radius-lg)] border border-[var(--ws-color-border)] bg-surface shadow-none"
      >
        <header className="ws-dawn-band border-b border-[var(--ws-color-border-secondary)] px-[var(--ws-space-4)] py-[var(--ws-space-4)] sm:px-7 sm:py-6">
          <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
            <div className="flex min-w-0 items-start gap-3.5">
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[color-mix(in_srgb,var(--ws-color-primary)_18%,transparent)] bg-primary-soft text-primary"
              >
                <ShieldCheck className="h-5 w-5" strokeWidth={1.85} />
              </span>
              <div className="min-w-0">
                <h1
                  id="privacy-page-title"
                  className="m-0 text-xl font-semibold leading-[var(--ws-line-height-heading)] tracking-[var(--ws-letter-spacing-tight)] text-text-base"
                >
                  隐私与同意
                </h1>
                <p className="mt-1.5 mb-0 max-w-[40rem] text-sm leading-6 text-text-secondary">
                  管理平台对你个人数据的处理同意；不同意或撤回仅停止后续对应功能的数据处理，不会影响基本浏览与常规学习，也不会删除已有历史记录。
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center sm:pt-0.5">
              <Badge
                variant="neutral"
                className="max-w-full gap-1.5 border-[var(--ws-color-border)] bg-[var(--ws-color-surface-2)] px-3 py-1 font-normal text-text-secondary"
              >
                {displayName ? (
                  <>
                    <UserRound
                      className="h-3.5 w-3.5 shrink-0 text-text-tertiary"
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      <span className="text-text-tertiary">当前账号：</span>
                      <span className="font-medium text-text-base">{displayName}</span>
                    </span>
                  </>
                ) : (
                  <span>可随时调整与撤回</span>
                )}
              </Badge>
            </div>
          </div>
        </header>

        <section aria-labelledby="privacy-consent-section-title" className="bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-header-bg)] px-[var(--ws-space-4)] py-2.5 sm:px-7">
            <h2
              id="privacy-consent-section-title"
              className="m-0 text-xs font-semibold tracking-wide text-text-secondary"
            >
              数据处理授权项
            </h2>
            <span className="text-xs leading-5 text-text-tertiary">
              按单项独立调整并保存
            </span>
          </div>
          <PrivacyConsentPanel />
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ws-color-border-secondary)] bg-[var(--ws-table-footer-bg)] px-[var(--ws-space-4)] py-3.5 sm:px-7">
          <p className="m-0 flex items-center gap-1.5 text-xs leading-5 text-text-tertiary">
            <Info className="h-3.5 w-3.5 shrink-0 text-text-tertiary" aria-hidden="true" />
            <span>变更即时生效，历史授权记录将按合规留痕。</span>
          </p>
          <Button
            variant="outline"
            className="text-text-secondary hover:text-primary"
            onClick={() => void navigate("/home")}
          >
            <ArrowLeft aria-hidden="true" />
            返回首页
          </Button>
        </footer>
      </article>
    </div>
  );
};

export default PrivacyPage;
