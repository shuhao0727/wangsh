import type { CSSProperties } from "react";
import {
  BookOpen,
  ChevronRight,
  FileText,
  FolderCode,
  Laptop,
  MessagesSquare,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import "./HomeModules.css";

const MODULES = [
  {
    id: "ai-agents",
    flagKey: "ai_agents_nav_enabled",
    title: "AI 智能体",
    desc: "智能对话与助教",
    path: "/ai-agents",
    icon: MessagesSquare,
    tone: "primary",
  },
  {
    id: "it-technology",
    flagKey: "it_technology_nav_enabled",
    title: "信息科技",
    desc: "课程 · 公开课 · 会考",
    path: "/it-technology",
    icon: Laptop,
    tone: "info",
  },
  {
    id: "informatics",
    flagKey: "informatics_competition_nav_enabled",
    title: "信息学竞赛",
    desc: "讲义与算法阅读",
    path: "/informatics",
    icon: BookOpen,
    tone: "indigo",
  },
  {
    id: "personal-programs",
    flagKey: "personal_programs_nav_enabled",
    title: "个人程序",
    desc: "校本课工作台",
    path: "/personal-programs",
    icon: FolderCode,
    tone: "violet",
  },
  {
    id: "articles",
    flagKey: "articles_nav_enabled",
    title: "文章",
    desc: "专栏与学习笔记",
    path: "/articles",
    icon: FileText,
    tone: "warning",
  },
] as const;

interface HomeModulesProps {
  visibleFlags?: Record<string, boolean>;
}

export function HomeModules({ visibleFlags }: HomeModulesProps) {
  const navigate = useNavigate();
  const visibleModules = MODULES.filter((mod) => visibleFlags?.[mod.flagKey] !== false);

  if (visibleModules.length === 0) return null;

  return (
    <nav
      id="home-modules"
      aria-label="学习入口"
      className="home-modules"
      style={{ "--mod-cols": visibleModules.length } as CSSProperties}
    >
      {visibleModules.map(({ id, title, desc, path, icon: Icon, tone }) => (
        <button
          key={id}
          type="button"
          className="home-module"
          data-tone={tone}
          onClick={() => void navigate(path)}
        >
          <span className="home-module-icon" aria-hidden="true">
            <Icon strokeWidth={1.8} />
          </span>
          <span className="home-module-body">
            <span className="home-module-title">{title}</span>
            <span className="home-module-desc">{desc}</span>
          </span>
          <ChevronRight className="home-module-arrow" strokeWidth={1.8} aria-hidden="true" />
        </button>
      ))}
    </nav>
  );
}
