import React, { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  HedgehogAlertIllustration,
  HomeMorningSproutIcon,
} from "@/features/woodland/WoodlandIllustrations";
import { openLessonsApi, type PublicOpenLessonDetail } from "@/services/it/openLessons";
import { OpenLessonTutorDrawer } from "./OpenLessonTutorDrawer";
import { OPEN_LESSON_IFRAME_SANDBOX, useOpenLessonRelayBridge } from "./openLessonRelayBridge";

const OpenLessonPlayer: React.FC = () => {
  const { code = "" } = useParams<{ code: string }>();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [detail, setDetail] = useState<PublicOpenLessonDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tutorOpen, setTutorOpen] = useState(false);

  useOpenLessonRelayBridge(iframeRef, detail?.code || code, "student");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    openLessonsApi
      .getPublicDetail(code)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        document.title = `${data.title} - WangSh`;
      })
      .catch((err) => {
        if (!active) return;
        const msg =
          (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
          "未找到该公开课或尚未启用";
        setError(msg);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[var(--ws-color-bg)]">
        <div className="ws-woodland-loader" role="status" aria-live="polite">
          <span className="ws-woodland-loader__orb" aria-hidden="true">
            <HomeMorningSproutIcon className="h-7 w-7" />
          </span>
          <span className="ws-woodland-loader__text">正在载入公开课…</span>
        </div>
      </div>
    );
  }

  if (error || !detail || !detail.hosted_student_url) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-[var(--ws-color-bg)] p-6 text-center">
        <HedgehogAlertIllustration className="h-20 w-20" />
        <div className="space-y-1">
          <h1 className="text-base font-medium text-[var(--ws-color-text)]">公开课暂不可用</h1>
          <p className="text-sm text-[var(--ws-color-text-secondary)]">
            {error || "该公开课尚未上传学生端课件资源包"}
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/it-technology">
            <ArrowLeft className="h-4 w-4" />
            返回信息科技目录
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--ws-color-bg)]">
      <div className="relative min-w-0 flex-1">
        <iframe
          ref={iframeRef}
          src={detail.hosted_student_url}
          title={detail.title}
          sandbox={OPEN_LESSON_IFRAME_SANDBOX}
          className="h-full w-full border-0 bg-[var(--ws-color-surface)]"
        />
        {detail.has_tutor && !tutorOpen && (
          <button
            type="button"
            onClick={() => setTutorOpen(true)}
            className="fixed right-4 bottom-5 z-30 inline-flex items-center gap-2 rounded-full border border-[var(--ws-color-border)] bg-[var(--ws-color-primary)] px-4 py-2.5 text-sm font-medium text-white shadow-md transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg active:scale-95"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>AI 助教</span>
          </button>
        )}
      </div>

      {detail.has_tutor && (
        <OpenLessonTutorDrawer
          lessonCode={detail.code}
          lessonTitle={detail.title}
          agentName={detail.tutor_agent_name || "AI 学习助教"}
          open={tutorOpen}
          onClose={() => setTutorOpen(false)}
        />
      )}
    </div>
  );
};

export default OpenLessonPlayer;
