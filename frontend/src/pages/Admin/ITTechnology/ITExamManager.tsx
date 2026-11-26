import React, { useEffect, useState } from "react";
import { ArrowLeft, BarChart3, BookOpen, Bot, Database } from "lucide-react";
import { Button } from "@/components/ui/button";
import AiConfigTab from "./itExam/AiConfigTab";
import AnalyticsTab from "./itExam/AnalyticsTab";
import KnowledgePointsTab from "./itExam/KnowledgePointsTab";
import QuestionBankTab from "./itExam/QuestionBankTab";

export type ITExamManagerTab = "bank" | "knowledge" | "analytics" | "ai";

interface ITExamManagerProps {
  initialTab?: ITExamManagerTab;
  onBack?: () => void;
  onTabChange?: (tab: ITExamManagerTab) => void;
}

const TABS: Array<{ key: ITExamManagerTab; label: string; icon: React.ReactNode }> = [
  { key: "bank", label: "题库与白名单管理", icon: <Database className="h-3.5 w-3.5" aria-hidden="true" /> },
  { key: "knowledge", label: "常考知识点维护", icon: <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> },
  { key: "analytics", label: "学生成绩与学情", icon: <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" /> },
  { key: "ai", label: "AI 阅卷配置", icon: <Bot className="h-3.5 w-3.5" aria-hidden="true" /> },
];

const ITExamManager: React.FC<ITExamManagerProps> = ({
  initialTab = "bank",
  onBack,
  onTabChange,
}) => {
  const [tab, setTab] = useState<ITExamManagerTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--ws-color-border-secondary)] pb-0">
        {onBack ? (
          <div className="flex items-center gap-2 pb-2.5">
            <Button
              variant="ghost"
              size="icon"
              className="h-[var(--ws-control-height-sm)] w-[var(--ws-control-height-sm)]"
              onClick={onBack}
              aria-label="返回 IT 应用管理"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <h2 className="text-sm font-semibold text-text-base">信息技术会考 · 教研与阅卷管理中心</h2>
          </div>
        ) : null}

        <div
          role="tablist"
          className="flex flex-wrap items-center gap-5"
          aria-label="会考管理页签"
        >
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(t.key);
                  onTabChange?.(t.key);
                }}
                className={
                  "relative -mb-px inline-flex h-10 items-center gap-1.5 border-b-2 text-sm font-medium transition-colors " +
                  (active
                    ? "border-primary font-semibold text-primary"
                    : "border-transparent text-text-secondary hover:text-text-base")
                }
              >
                {t.icon}
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" className="flex min-h-0 flex-1 flex-col pt-3.5">
        {tab === "bank" && <QuestionBankTab />}
        {tab === "knowledge" && <KnowledgePointsTab />}
        {tab === "analytics" && <AnalyticsTab />}
        {tab === "ai" && <AiConfigTab />}
      </div>
    </div>
  );
};

export default ITExamManager;
