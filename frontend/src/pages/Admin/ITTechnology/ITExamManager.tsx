import React, { useState } from "react";
import { ArrowLeft, BarChart3, BookOpen, Bot, Database } from "lucide-react";
import { Button } from "@/components/ui/button";
import AiConfigTab from "./itExam/AiConfigTab";
import AnalyticsTab from "./itExam/AnalyticsTab";
import KnowledgePointsTab from "./itExam/KnowledgePointsTab";
import QuestionBankTab from "./itExam/QuestionBankTab";

interface ITExamManagerProps {
  initialTab?: "bank" | "knowledge" | "analytics" | "ai";
  onBack?: () => void;
}

type ManagerTab = "bank" | "knowledge" | "analytics" | "ai";

const TABS: Array<{ key: ManagerTab; label: string; icon: React.ReactNode }> = [
  { key: "bank", label: "题库与白名单管理", icon: <Database className="h-3.5 w-3.5" /> },
  { key: "knowledge", label: "常考知识点维护", icon: <BookOpen className="h-3.5 w-3.5" /> },
  { key: "analytics", label: "学生成绩与学情", icon: <BarChart3 className="h-3.5 w-3.5" /> },
  { key: "ai", label: "AI 阅卷配置", icon: <Bot className="h-3.5 w-3.5" /> },
];

const ITExamManager: React.FC<ITExamManagerProps> = ({ initialTab = "bank", onBack }) => {
  const [tab, setTab] = useState<ManagerTab>(initialTab);

  return (
    <div className="rounded-xl bg-surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-secondary px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          {onBack && (
            <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onBack} aria-label="返回 IT 应用管理">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <div>
            <h2 className="text-sm font-bold text-text-base">信息技术会考 · 教研与阅卷管理中心</h2>
            <p className="text-xs text-text-tertiary">
              三大去重母题库、常考知识点手册、班级成绩学情导出与双层 AI 阅卷配置
            </p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1" aria-label="会考管理页签">
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={
                  "inline-flex items-center gap-1.5 rounded-md border-0 px-2.5 py-1.5 text-xs font-medium transition-colors " +
                  (active
                    ? "bg-[var(--ws-color-primary-soft)] text-primary font-semibold"
                    : "bg-transparent text-text-secondary hover:bg-[var(--ws-color-workspace-muted)] hover:text-text-base")
                }
              >
                {t.icon}
                {t.label}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-5">
        {tab === "bank" && <QuestionBankTab />}
        {tab === "knowledge" && <KnowledgePointsTab />}
        {tab === "analytics" && <AnalyticsTab />}
        {tab === "ai" && <AiConfigTab />}
      </div>
    </div>
  );
};

export default ITExamManager;
