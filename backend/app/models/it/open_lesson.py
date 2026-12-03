"""信息科技公开课分类与课程目录模型（it_ 前缀）。"""

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.db.database import Base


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
    """公开课条目（收纳内置互动公开课及后台新增自定义公开课）。"""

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
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    category = relationship("ItOpenLessonCategory", back_populates="lessons")
