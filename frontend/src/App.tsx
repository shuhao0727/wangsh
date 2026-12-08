import React, { Suspense, lazy, useEffect } from "react";
import { Routes, Route, Navigate, useParams } from "react-router-dom";
import { HomeMorningSproutIcon } from "@/features/woodland/WoodlandIllustrations";
import { syncWoodlandDocumentAttributes } from "@/features/woodland/preferences";
import { showMessage } from "@/lib/toast";
import BasicLayout from "@layouts/BasicLayout";
import AdminLayout from "@layouts/AdminLayout";
import AdminEditorLayout from "@layouts/AdminEditorLayout";
import AdminGuard from "@components/Auth/AdminGuard";
import AuthenticatedGuard from "@components/Auth/AuthenticatedGuard";
import RoleGuard from "@components/Auth/RoleGuard";
import ITTechnologyGuard from "@components/Auth/ITTechnologyGuard";
import { IT_GAMES_ADMIN_ROLES } from "@components/Auth/ITGamesAccess";
import {
  ADMIN_ROLES,
  IT_TECHNOLOGY_MANAGEMENT_ROLES,
  STAFF_ROLES,
  SUPER_ADMIN_ROLES,
  type AppRole,
} from "@components/Auth/roleAccess";
import GlobalErrorBoundary from "@components/Common/GlobalErrorBoundary";
import PageErrorBoundary from "@components/Common/PageErrorBoundary";
import {
  AUTH_EXPIRED_EVENT,
  clearPersistedAuthExpiredDetail,
  consumeAuthExpiredDetail,
  type AuthExpiredDetail,
} from "@services/api";

// 旧路由兼容重定向
const ArticleEditRedirect: React.FC = () => {
  const { id } = useParams();
  return <Navigate to={`/admin/articles/editor/${id}`} replace />;
};

// 页面懒加载
const HomePage = lazy(() => import("./pages/Home"));
const AIAgentsPage = lazy(() => import("./pages/AIAgents"));
const InformaticsPage = lazy(() => import("./pages/Informatics"));
const InformaticsDetailPage = lazy(() => import("./pages/Informatics/Detail"));
const ITTechnologyPage = lazy(() => import("./pages/ITTechnology"));
const ITExamPage = lazy(() => import("./pages/ITTechnology/ITExamPage"));
const ITTechnologyPythonLabPage = lazy(() => import("./pages/ITTechnology/PythonLab"));
const QuietTreePage = lazy(() => import("./pages/ITTechnology/QuietTree"));
const RollCallPage = lazy(() => import("./pages/ITTechnology/RollCallPage"));
const MLFullPage = lazy(() => import("./pages/ITTechnology/MLFullPage"));
const AIFullPage = lazy(() => import("./pages/ITTechnology/AIFullPage"));
const AgentsFullPage = lazy(() => import("./pages/ITTechnology/AgentsFullPage"));
const OpenLessonPlayerPage = lazy(() => import("./pages/ITTechnology/OpenLessonPlayer"));
const OpenLessonTeacherPage = lazy(() => import("./pages/ITTechnology/OpenLessonTeacherView"));
const MindmapGalleryPage = lazy(() => import("./pages/MindmapGallery"));
const MindmapPreviewPage = lazy(() => import("./pages/MindmapPreview"));
const PersonalProgramsPage = lazy(() => import("./pages/PersonalPrograms"));
const ArticlesPage = lazy(() => import("./pages/Articles"));
const ArticleDetailPage = lazy(() => import("./pages/Articles/Detail"));
const XbkPage = lazy(() => import("./pages/Xbk"));
const PrivacyPage = lazy(() => import("./pages/Privacy"));
const NotFoundPage = lazy(() => import("./pages/NotFound"));

// 管理员页面懒加载
const AdminDashboardPage = lazy(() => import("./pages/Admin/Dashboard"));
const AdminUsersPage = lazy(() => import("./pages/Admin/Users"));
const AdminAIAgentsPage = lazy(() => import("./pages/Admin/AIAgents"));
const AdminAgentDataPage = lazy(() => import("./pages/Admin/AgentData"));
const TaskAnalysisResultPage = lazy(() => import("./pages/Admin/AgentData/TaskAnalysisResultPage"));
const HotAnalysisResultPage = lazy(() => import("./pages/Admin/AgentData/results/HotAnalysisResultPage"));
const ChainAnalysisResultPage = lazy(() => import("./pages/Admin/AgentData/results/ChainAnalysisResultPage"));
const TaskAnalysisNewPage = lazy(() => import("./pages/Admin/AgentData/TaskAnalysisNewPage"));
const TaskAnalysisComparePage = lazy(() => import("./pages/Admin/AgentData/TaskAnalysisComparePage"));
const LockCrackerPage = lazy(() => import("./pages/Games/LockCracker"));
const GamesPage = lazy(() => import("./pages/Games"));
const KnnPage = lazy(() => import("./pages/Games/Knn"));
const GameConfigPage = lazy(() => import("./pages/Games/GameConfig"));
const GamesRepoPage = lazy(() => import("./pages/ITTechnology/GamesRepo"));
const AdminGroupDiscussionPage = lazy(() => import("./pages/Admin/GroupDiscussion"));
const AdminInformaticsPage = lazy(() => import("./pages/Admin/Informatics"));
const AdminITTechnologyPage = lazy(() => import("./pages/Admin/ITTechnology"));
const AdminOpenLessonsPage = lazy(() => import("./pages/Admin/ITTechnology/OpenLessonsManager"));
const AdminOpenLessonStudioPage = lazy(() => import("./pages/Admin/ITTechnology/OpenLessonStudio"));
const AdminGamesManagerPage = lazy(() => import("./pages/Admin/ITTechnology/GamesManager"));
const AdminPersonalProgramsPage = lazy(
  () => import("./pages/Admin/PersonalPrograms"),
);
const AdminArticlesPage = lazy(() => import("./pages/Admin/Articles"));
const AdminArticleEditorPage = lazy(() => import("./pages/Admin/Articles/EditorPage"));
const AdminTypstEditorPage = lazy(() => import("./pages/Admin/Informatics/EditorPage"));
const AdminSystemPage = lazy(() => import("./pages/Admin/System"));
const AdminAssessmentPage = lazy(() => import("./pages/Admin/Assessment"));
const AdminAssessmentEditorPage = lazy(() => import("./pages/Admin/Assessment/EditorPage"));
const AdminAssessmentQuestionsPage = lazy(() => import("./pages/Admin/Assessment/QuestionsPage"));
const AdminAssessmentStatisticsPage = lazy(() => import("./pages/Admin/Assessment/StatisticsPage"));
const AdminLearningEditorPage = lazy(() => import("./pages/Admin/ITTechnology/learning/EditorPage"));
const AdminTabEditorPage = lazy(() => import("./pages/Admin/ITTechnology/learning/TabEditorPage"));
const AdminMindMapEditorPage = lazy(() => import("./pages/Admin/ITTechnology/learning/MindMapEditor"));
const AdminClassroomInteractionPage = lazy(() => import("./pages/Admin/ClassroomInteraction"));
const AdminClassroomPlanPage = lazy(() => import("./pages/Admin/ClassroomPlan/PlanPage"));
const AdminMLBookEditorPage = lazy(() => import("./pages/Admin/ITTechnology/ml/editor/MlBookEditor"));
const LoginPage = lazy(() => import("./pages/Auth/Login"));

// 加载中组件（玉露晨光呼吸嫩芽）
const LoadingIndicator = (
  <div className="ws-woodland-loader" role="status" aria-live="polite">
    <span className="ws-woodland-loader__orb" aria-hidden="true">
      <HomeMorningSproutIcon className="h-7 w-7" />
    </span>
    <span className="ws-woodland-loader__text">正在展开画布…</span>
  </div>
);

const guarded = (roles: readonly AppRole[], element: React.ReactNode) => (
  <RoleGuard roles={roles}>{element}</RoleGuard>
);

function App() {
  useEffect(() => {
    syncWoodlandDocumentAttributes();
    const daylightTimer = window.setInterval(() => syncWoodlandDocumentAttributes(), 15 * 60 * 1000);
    const onAuthExpired = (event: Event) => {
      const detail = (event as CustomEvent<Partial<AuthExpiredDetail>>).detail;
      const reason = typeof detail?.reason === "string" && detail.reason.trim()
        ? detail.reason.trim()
        : "登录已过期，请重新登录";
      clearPersistedAuthExpiredDetail();
      if (detail?.kind === "replaced") {
        showMessage.error({ content: "你的账号已在其他地方登录，当前设备已下线，请重新登录", key: "auth-expired", duration: 6000 });
        return;
      }
      if (detail?.kind === "ip_changed") {
        showMessage.error({ content: reason, key: "auth-expired", duration: 5000 });
        return;
      }
      showMessage.warning({ content: reason, key: "auth-expired", duration: 4000 });
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired as EventListener);

    const cachedDetail = consumeAuthExpiredDetail();
    if (cachedDetail) {
      onAuthExpired(new CustomEvent(AUTH_EXPIRED_EVENT, { detail: cachedDetail }));
    }

    return () => {
      window.clearInterval(daylightTimer);
      window.removeEventListener(AUTH_EXPIRED_EVENT, onAuthExpired as EventListener);
    };
  }, []);

  return (
    <div className="full-height">
      <div className="full-height">
        <GlobalErrorBoundary>
          <Suspense fallback={LoadingIndicator}>
            <Routes>
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/it-technology/ml" element={<PageErrorBoundary pageName="ml"><MLFullPage /></PageErrorBoundary>} />
            <Route path="/it-technology/ai" element={<PageErrorBoundary pageName="ai"><AIFullPage /></PageErrorBoundary>} />
            <Route path="/it-technology/agents" element={<PageErrorBoundary pageName="agents"><AgentsFullPage /></PageErrorBoundary>} />
            <Route path="/it-technology/quiet-tree" element={<PageErrorBoundary pageName="quiet-tree"><QuietTreePage /></PageErrorBoundary>} />
            <Route path="/it-technology/roll-call" element={<PageErrorBoundary pageName="roll-call"><RollCallPage /></PageErrorBoundary>} />
            <Route path="/it-technology/python-lab" element={<PageErrorBoundary pageName="python-lab"><ITTechnologyPythonLabPage /></PageErrorBoundary>} />
            <Route path="/it-technology/python-lab/:id" element={<PageErrorBoundary pageName="python-lab"><ITTechnologyPythonLabPage /></PageErrorBoundary>} />
            <Route path="/it-technology/open-lesson/:code" element={<PageErrorBoundary pageName="open-lesson-player"><OpenLessonPlayerPage /></PageErrorBoundary>} />
            <Route path="/it-technology/open-lesson/:code/teacher" element={guarded(IT_TECHNOLOGY_MANAGEMENT_ROLES, <PageErrorBoundary pageName="open-lesson-teacher"><OpenLessonTeacherPage /></PageErrorBoundary>)} />
            <Route path="/task-analysis/new" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="task-analysis-new"><TaskAnalysisNewPage /></PageErrorBoundary>)} />
            <Route path="/task-analysis/compare" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="task-analysis-compare"><TaskAnalysisComparePage /></PageErrorBoundary>)} />
            <Route path="/task-analysis/:analysisId" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="task-analysis-result"><TaskAnalysisResultPage /></PageErrorBoundary>)} />
            <Route path="/task-analysis/hot/:analysisId" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="hot-analysis"><HotAnalysisResultPage /></PageErrorBoundary>)} />
            <Route path="/task-analysis/chains/:analysisId" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="chain-analysis"><ChainAnalysisResultPage /></PageErrorBoundary>)} />
            <Route path="/games/lock-cracker" element={<PageErrorBoundary pageName="lock-cracker"><LockCrackerPage /></PageErrorBoundary>} />
            <Route path="/games" element={<PageErrorBoundary pageName="games"><GamesPage /></PageErrorBoundary>} />
            <Route path="/games/knn" element={<PageErrorBoundary pageName="knn"><KnnPage /></PageErrorBoundary>} />
            <Route path="/games/knn/:batchId" element={<PageErrorBoundary pageName="knn"><KnnPage /></PageErrorBoundary>} />
            <Route path="/admin/games/config" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="game-config"><GameConfigPage /></PageErrorBoundary>)} />
            <Route path="/mindmaps" element={<PageErrorBoundary pageName="mindmap-gallery"><MindmapGalleryPage /></PageErrorBoundary>} />
            <Route path="/mindmap-preview" element={<PageErrorBoundary pageName="mindmap-preview"><MindmapPreviewPage /></PageErrorBoundary>} />

            <Route element={<BasicLayout />}>
              <Route path="/home" element={<PageErrorBoundary pageName="home"><HomePage /></PageErrorBoundary>} />
              <Route path="/ai-agents" element={<AuthenticatedGuard><PageErrorBoundary pageName="ai-agents"><AIAgentsPage /></PageErrorBoundary></AuthenticatedGuard>} />
              <Route path="/informatics" element={<PageErrorBoundary pageName="informatics"><InformaticsPage /></PageErrorBoundary>} />
              <Route path="/informatics/:id" element={<PageErrorBoundary pageName="informatics-detail"><InformaticsDetailPage /></PageErrorBoundary>} />
              <Route path="/it-technology" element={<PageErrorBoundary pageName="it-technology"><ITTechnologyPage /></PageErrorBoundary>} />
              <Route path="/it-technology/exam" element={<PageErrorBoundary pageName="it-exam"><ITExamPage /></PageErrorBoundary>} />
              <Route path="/it-technology/games" element={<PageErrorBoundary pageName="it-games-repo"><GamesRepoPage /></PageErrorBoundary>} />
              <Route path="/personal-programs" element={<PageErrorBoundary pageName="personal-programs"><PersonalProgramsPage /></PageErrorBoundary>} />
              <Route path="/privacy" element={<AuthenticatedGuard><PageErrorBoundary pageName="privacy"><PrivacyPage /></PageErrorBoundary></AuthenticatedGuard>} />
              <Route path="/xbk" element={<PageErrorBoundary pageName="xbk"><XbkPage /></PageErrorBoundary>} />
              <Route path="/articles" element={<PageErrorBoundary pageName="articles"><ArticlesPage /></PageErrorBoundary>} />
              <Route path="/articles/:slug" element={<PageErrorBoundary pageName="article-detail"><ArticleDetailPage /></PageErrorBoundary>} />
              <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
            </Route>

            <Route
              element={
                <AdminGuard>
                  <AdminLayout />
                </AdminGuard>
              }
            >
              <Route path="/admin/dashboard" element={<PageErrorBoundary pageName="admin-dashboard"><AdminDashboardPage /></PageErrorBoundary>} />
              <Route path="/admin/users" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="admin-users"><AdminUsersPage /></PageErrorBoundary>)} />
              <Route path="/admin/ai-agents" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="admin-ai-agents"><AdminAIAgentsPage /></PageErrorBoundary>)} />
              <Route path="/admin/agent-data" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="admin-agent-data"><AdminAgentDataPage /></PageErrorBoundary>)} />
              <Route path="/admin/group-discussion" element={<PageErrorBoundary pageName="admin-group-discussion"><AdminGroupDiscussionPage /></PageErrorBoundary>} />
              <Route path="/admin/informatics" element={guarded(STAFF_ROLES, <PageErrorBoundary pageName="admin-informatics"><AdminInformaticsPage /></PageErrorBoundary>)} />
              <Route path="/admin/it-technology" element={<ITTechnologyGuard><PageErrorBoundary pageName="admin-it-technology"><AdminITTechnologyPage /></PageErrorBoundary></ITTechnologyGuard>} />
              <Route path="/admin/it-technology/open-lessons" element={guarded(IT_TECHNOLOGY_MANAGEMENT_ROLES, <PageErrorBoundary pageName="admin-open-lessons"><AdminOpenLessonsPage /></PageErrorBoundary>)} />
              <Route path="/admin/it-technology/open-lessons/:id/studio" element={guarded(IT_TECHNOLOGY_MANAGEMENT_ROLES, <PageErrorBoundary pageName="admin-open-lesson-studio"><AdminOpenLessonStudioPage /></PageErrorBoundary>)} />
              <Route
                path="/admin/it-technology/games"
                element={
                  <RoleGuard roles={IT_GAMES_ADMIN_ROLES}>
                    <PageErrorBoundary pageName="admin-games-manager">
                      <AdminGamesManagerPage />
                    </PageErrorBoundary>
                  </RoleGuard>
                }
              />
              <Route path="/admin/personal-programs" element={guarded(SUPER_ADMIN_ROLES, <PageErrorBoundary pageName="admin-personal-programs"><AdminPersonalProgramsPage /></PageErrorBoundary>)} />
              <Route path="/admin/articles" element={guarded(SUPER_ADMIN_ROLES, <PageErrorBoundary pageName="admin-articles"><AdminArticlesPage /></PageErrorBoundary>)} />
              <Route path="/admin/assessment" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="admin-assessment"><AdminAssessmentPage /></PageErrorBoundary>)} />
              <Route path="/admin/assessment/:id/questions" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="admin-assessment-questions"><AdminAssessmentQuestionsPage /></PageErrorBoundary>)} />
              <Route path="/admin/assessment/:id/statistics" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="admin-assessment-statistics"><AdminAssessmentStatisticsPage /></PageErrorBoundary>)} />
              <Route path="/admin/classroom-interaction" element={<PageErrorBoundary pageName="admin-classroom-interaction"><AdminClassroomInteractionPage /></PageErrorBoundary>} />
              <Route path="/admin/classroom-plan" element={<PageErrorBoundary pageName="admin-classroom-plan"><AdminClassroomPlanPage /></PageErrorBoundary>} />
              <Route path="/admin/it-technology/ml-book-editor" element={guarded(IT_TECHNOLOGY_MANAGEMENT_ROLES, <PageErrorBoundary pageName="admin-ml-book-editor"><AdminMLBookEditorPage /></PageErrorBoundary>)} />
              <Route path="/admin/system" element={guarded(SUPER_ADMIN_ROLES, <PageErrorBoundary pageName="admin-system"><AdminSystemPage /></PageErrorBoundary>)} />
            </Route>

            <Route
              element={
                <AdminGuard>
                  <AdminEditorLayout />
                </AdminGuard>
              }
            >
              <Route path="/admin/articles/editor/new" element={guarded(SUPER_ADMIN_ROLES, <PageErrorBoundary pageName="article-editor"><AdminArticleEditorPage /></PageErrorBoundary>)} />
              <Route path="/admin/articles/editor/:id" element={guarded(SUPER_ADMIN_ROLES, <PageErrorBoundary pageName="article-editor"><AdminArticleEditorPage /></PageErrorBoundary>)} />
              <Route path="/admin/articles/new" element={<Navigate to="/admin/articles/editor/new" replace />} />
              <Route path="/admin/articles/edit/:id" element={<ArticleEditRedirect />} />
              <Route path="/admin/it-technology/learning/:moduleKey" element={guarded(IT_TECHNOLOGY_MANAGEMENT_ROLES, <PageErrorBoundary pageName="learning-editor"><AdminLearningEditorPage /></PageErrorBoundary>)} />
              <Route path="/admin/it-technology/learning/:moduleKey/:section" element={guarded(IT_TECHNOLOGY_MANAGEMENT_ROLES, <PageErrorBoundary pageName="tab-editor"><AdminTabEditorPage /></PageErrorBoundary>)} />
              <Route path="/admin/it-technology/mindmap/:moduleKey" element={guarded(IT_TECHNOLOGY_MANAGEMENT_ROLES, <PageErrorBoundary pageName="mindmap-editor"><AdminMindMapEditorPage /></PageErrorBoundary>)} />
              <Route path="/admin/informatics/editor/new" element={guarded(STAFF_ROLES, <PageErrorBoundary pageName="informatics-editor"><AdminTypstEditorPage /></PageErrorBoundary>)} />
              <Route path="/admin/informatics/editor/:id" element={guarded(STAFF_ROLES, <PageErrorBoundary pageName="informatics-editor"><AdminTypstEditorPage /></PageErrorBoundary>)} />
              <Route path="/admin/assessment/editor/new" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="assessment-editor"><AdminAssessmentEditorPage /></PageErrorBoundary>)} />
              <Route path="/admin/assessment/editor/:id" element={guarded(ADMIN_ROLES, <PageErrorBoundary pageName="assessment-editor"><AdminAssessmentEditorPage /></PageErrorBoundary>)} />
            </Route>

            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          </Suspense>
        </GlobalErrorBoundary>
      </div>
    </div>
  );
}

export default App;
