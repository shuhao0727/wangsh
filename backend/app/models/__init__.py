"""
数据库模型定义 - 模块化结构
支持新的表名前缀方案：sys_ (系统表), wz_ (文章表), znt_ (智能体表)
"""

from app.db.database import Base

# 从模块化结构导入模型
# 核心系统模型 (sys_ 前缀)
from .core import User, RefreshToken, FeatureFlag, AuditLog, UserConsent
from .auth import AuthSessionState, AuthAuthority

# 文章系统模型 (wz_ 前缀)
from .articles import Article, Category, MarkdownStyle

# 智能体模型 (znt_ 前缀)
from .agents import (
    AIAgent,
    ZntConversation,
    ZntConversationSession,
    AgentAnalysisPromptTemplate,
    GroupDiscussionSession,
    GroupDiscussionMessage,
    GroupDiscussionAnalysis,
    OptimizeLog,
)

# 校本课模型 (xbk_ 前缀)
from .xbk import XbkStudent, XbkCourse, XbkSelection

# 信息学/笔记模型 (inf_ 前缀)
from .informatics import (
    TypstNote,
    TypstAsset,
    TypstStyle,
    TypstCategory,
    InformaticsGithubSyncSetting,
    InformaticsGithubSyncSource,
    InformaticsGithubSyncRun,
)

# 自主检测模型 (znt_ 前缀)
from .assessment import (
    AssessmentConfig,
    AssessmentQuestion,
    AssessmentSession,
    AssessmentAnswer,
    AssessmentBasicProfile,
    StudentProfile,
    AssessmentConfigAgent,
)

# 课堂互动模型 (znt_ 前缀)
from .classroom import ClassroomActivity, ClassroomResponse, ClassroomPlan, ClassroomPlanItem

# 信息技术模型 (xxjs_ 前缀)
from .xxjs.dianming import XxjsDianming

# 学习进度模型 (sys_ 前缀)
from .learning import LearningChapter, LearningContentItem, LearningProgress

# ML 学习书模型 (ml_ 前缀)
from .ml import MLBook, MLBookChapter  # noqa: F401

# IT 游戏资源库与信息技术会考模型 (it_ 前缀)
from .it import (
    GameResource,
    GameDownloadLog,
    ItExamKnowledgePoint,
    ItExamQuestion,
    ItExamPaper,
    ItExamAttempt,
    ItExamStudentMastery,
    ItOpenLessonCategory,
    ItOpenLesson,
    ItOpenLessonBatch,
    ItOpenLessonSubmission,
)
from .it.knn import KnnBatch, KnnRosterEntry, KnnSubmission

__all__ = [
    "KnnBatch", "KnnRosterEntry", "KnnSubmission",
    "Base",
    "User",
    "RefreshToken",
    "AuthSessionState", "AuthAuthority",
    "FeatureFlag",
    "AuditLog",
    "UserConsent",
    "Article",
    "Category",
    "MarkdownStyle",
    "AIAgent",
    "ZntConversation",
    "ZntConversationSession",
    "AgentAnalysisPromptTemplate",
    "GroupDiscussionSession",
    "GroupDiscussionMessage",
    "GroupDiscussionAnalysis",
    "OptimizeLog",
    "XbkStudent",
    "XbkCourse",
    "XbkSelection",
    "TypstNote",
    "TypstAsset",
    "TypstStyle",
    "TypstCategory",
    "InformaticsGithubSyncSetting",
    "InformaticsGithubSyncSource",
    "InformaticsGithubSyncRun",
    "XxjsDianming",
    "AssessmentConfig",
    "AssessmentQuestion",
    "AssessmentSession",
    "AssessmentAnswer",
    "AssessmentBasicProfile",
    "StudentProfile",
    "AssessmentConfigAgent",
    "ClassroomActivity",
    "ClassroomResponse",
    "ClassroomPlan",
    "ClassroomPlanItem",
    "LearningProgress",
    "LearningContentItem",
    "LearningChapter",
    "MLBook",
    "MLBookChapter",
    "GameResource",
    "GameDownloadLog",
    "ItExamKnowledgePoint",
    "ItExamQuestion",
    "ItExamPaper",
    "ItExamAttempt",
    "ItExamStudentMastery",
    "ItOpenLessonCategory",
    "ItOpenLesson",
    "ItOpenLessonBatch",
    "ItOpenLessonSubmission",
]
