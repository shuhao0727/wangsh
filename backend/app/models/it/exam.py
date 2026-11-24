"""信息技术会考题库与智能阅卷系统 — 数据模型"""

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    func,
)
from app.db.database import Base


class ItExamKnowledgePoint(Base):
    """常考知识点分类总结表"""

    __tablename__ = "it_exam_knowledge_points"

    id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(64), unique=True, nullable=False, index=True)
    module_name = Column(String(120), nullable=False)
    title = Column(String(160), nullable=False)
    category = Column(String(32), nullable=False, default="theory")
    summary_md = Column(Text, nullable=False)
    sort_order = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class ItExamQuestion(Base):
    """去重后的唯一母题表（选择题 / 操作题 / 综合分析题）"""

    __tablename__ = "it_exam_questions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    section_type = Column(String(32), nullable=False, index=True)  # choice | operation | comprehensive
    question_type = Column(String(32), nullable=False)  # single | op_python | op_excel | op_access | composite
    content_hash = Column(String(64), unique=True, nullable=False)
    title = Column(String(240), nullable=False)
    knowledge_tag = Column(String(160), nullable=True, index=True)
    difficulty = Column(Integer, nullable=False, default=2)
    score = Column(Integer, nullable=False, default=2)
    stem_md = Column(Text, nullable=False)
    code_template = Column(Text, nullable=True)
    options_json = Column(JSON, nullable=True)
    answer_json = Column(JSON, nullable=False)
    grading_rubric_json = Column(JSON, nullable=True)
    analysis_md = Column(Text, nullable=True)
    source_refs = Column(JSON, nullable=False, default=list)
    appear_count = Column(Integer, nullable=False, default=1)
    asset_filename = Column(String(160), nullable=True)
    asset_blob_b64 = Column(Text, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )


class ItExamPaper(Base):
    """固定套卷与模拟组卷定义表"""

    __tablename__ = "it_exam_papers"

    id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(64), unique=True, nullable=False, index=True)
    title = Column(String(160), nullable=False)
    year_label = Column(String(32), nullable=False, default="2026汇编")
    duration_minutes = Column(Integer, nullable=False, default=45)
    total_score = Column(Integer, nullable=False, default=100)
    question_ids_json = Column(JSON, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class ItExamAttempt(Base):
    """学生做题与模拟考答卷成绩表（只保留得分与判分明细，不保存上传文件）"""

    __tablename__ = "it_exam_attempts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("sys_users.id", ondelete="CASCADE"), nullable=False, index=True)
    mode = Column(String(32), nullable=False)  # choice | operation | comprehensive | mock_random | mock_paper | wrong_retry
    paper_code = Column(String(64), nullable=True)
    title = Column(String(200), nullable=False)
    status = Column(String(24), nullable=False, default="in_progress")
    total_score = Column(Integer, nullable=False, default=100)
    earned_score = Column(Integer, nullable=False, default=0)
    duration_seconds = Column(Integer, nullable=False, default=0)
    questions_snapshot_json = Column(JSON, nullable=False)
    answers_json = Column(JSON, nullable=True)
    ai_summary = Column(Text, nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    submitted_at = Column(DateTime(timezone=True), nullable=True)


class ItExamStudentMastery(Base):
    """学生单题掌握度与错题本聚合表"""

    __tablename__ = "it_exam_student_mastery"
    __table_args__ = (
        UniqueConstraint("user_id", "question_id", name="uq_it_exam_mastery_user_question"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("sys_users.id", ondelete="CASCADE"), nullable=False, index=True)
    question_id = Column(Integer, ForeignKey("it_exam_questions.id", ondelete="CASCADE"), nullable=False, index=True)
    knowledge_tag = Column(String(160), nullable=True)
    section_type = Column(String(32), nullable=False)
    attempt_count = Column(Integer, nullable=False, default=0)
    correct_count = Column(Integer, nullable=False, default=0)
    wrong_count = Column(Integer, nullable=False, default=0)
    last_score = Column(Integer, nullable=False, default=0)
    max_score = Column(Integer, nullable=False, default=2)
    is_wrong_book = Column(Boolean, nullable=False, default=False)
    last_feedback = Column(Text, nullable=True)
    last_practiced_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
