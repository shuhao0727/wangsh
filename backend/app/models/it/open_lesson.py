"""信息科技公开课分类、课程目录与通用中转数据模型（it_ 前缀）。"""

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.database import Base

_JSON_COL = JSON().with_variant(JSONB(astext_type=String()), "postgresql")


class ItOpenLessonCategory(Base):
    """公开课自定义分类（如 AI、Python、校本课等）。"""

    __tablename__ = "it_open_lesson_categories"
    __table_args__ = (
        UniqueConstraint("slug", name="uq_it_open_lesson_categories_slug"),
        UniqueConstraint("name", name="uq_it_open_lesson_categories_name"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    slug = Column(String(64), nullable=False, index=True)
    name = Column(String(64), nullable=False)
    description = Column(String(240), nullable=True)
    sort_order = Column(Integer, nullable=False, default=0, server_default="0")
    is_active = Column(Boolean, nullable=False, default=True, server_default="true")
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    lessons = relationship("ItOpenLesson", back_populates="category")


class ItOpenLesson(Base):
    """公开课条目（收纳内置互动公开课、外链课及 .zip 托管双端 HTML 课件包）。"""

    __tablename__ = "it_open_lessons"
    __table_args__ = (
        UniqueConstraint("code", name="uq_it_open_lessons_code"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(64), nullable=False, index=True)
    category_id = Column(
        Integer,
        ForeignKey("it_open_lesson_categories.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    title = Column(String(120), nullable=False)
    subtitle = Column(String(240), nullable=True)
    href = Column(String(500), nullable=False)
    open_in_new_tab = Column(Boolean, nullable=False, default=False, server_default="false")
    icon_key = Column(String(48), nullable=False, default="presentation", server_default="presentation")
    is_builtin = Column(Boolean, nullable=False, default=False, server_default="false")
    manager_href = Column(String(255), nullable=True)
    manager_label = Column(String(48), nullable=True)
    sort_order = Column(Integer, nullable=False, default=0, server_default="0")
    is_enabled = Column(Boolean, nullable=False, default=True, server_default="true")
    lesson_type = Column(String(24), nullable=False, default="link", server_default="link")
    package_version = Column(Integer, nullable=False, default=0, server_default="0")
    student_entry = Column(String(255), nullable=True)
    teacher_entry = Column(String(255), nullable=True)
    tutor_agent_id = Column(Integer, nullable=True)
    active_batch_id = Column(Integer, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    category = relationship("ItOpenLessonCategory", back_populates="lessons")
    batches = relationship(
        "ItOpenLessonBatch",
        back_populates="lesson",
        cascade="all, delete-orphan",
    )


class ItOpenLessonBatch(Base):
    """公开课中转场次（按班级/课时隔离提交数据，学生免输码自动进入当前活跃场次）。"""

    __tablename__ = "it_open_lesson_batches"

    id = Column(Integer, primary_key=True, autoincrement=True)
    lesson_id = Column(
        Integer,
        ForeignKey("it_open_lessons.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    label = Column(String(120), nullable=False, default="默认场次", server_default="默认场次")
    state_json = Column(_JSON_COL, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    lesson = relationship("ItOpenLesson", back_populates="batches")
    submissions = relationship(
        "ItOpenLessonSubmission",
        back_populates="batch",
        cascade="all, delete-orphan",
    )


class ItOpenLessonSubmission(Base):
    """公开课通用中转提交记录（任意 JSON 载荷，由各 HTML 课件自行定义结构）。"""

    __tablename__ = "it_open_lesson_submissions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    batch_id = Column(
        Integer,
        ForeignKey("it_open_lesson_batches.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    client_id = Column(String(64), nullable=True)
    student_name = Column(String(80), nullable=True)
    payload_json = Column(_JSON_COL, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())

    batch = relationship("ItOpenLessonBatch", back_populates="submissions")
