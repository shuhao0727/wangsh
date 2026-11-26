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
    title: "AI 智能体",
    desc: "智能对话与助教",
    path: "/ai-agents",
    icon: MessagesSquare,
    tone: "primary",
  },
  {
    id: "informatics",
    title: "信息学竞赛",
    desc: "讲义与算法阅读",
    path: "/informatics",
    icon: BookOpen,
    tone: "indigo",
  },
  {
    id: "it-technology",
    title: "信息技术",
    desc: "实验工具与会考",
    path: "/it-technology",
    icon: Laptop,
    tone: "info",
  },
  {
    id: "personal-programs",
    title: "个人程序",
    desc: "校本课工作台",
    path: "/personal-programs",
    icon: FolderCode,
    tone: "violet",
  },
  {
    id: "articles",
    title: "文章",
    desc: "专栏与学习笔记",
    path: "/articles",
    icon: FileText,
    tone: "warning",
  },
] as const;

export function HomeModules() {
  const navigate = useNavigate();

  return (
    <nav id="home-modules" aria-label="学习入口" className="home-modules">
      {MODULES.map(({ id, title, desc, path, icon: Icon, tone }) => (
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
