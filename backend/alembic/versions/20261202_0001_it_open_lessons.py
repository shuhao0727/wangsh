"""Add IT open lesson categories and lessons tables with default seed data.

Revision ID: 20261202_0001
Revises: 20261121_0001
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261202_0001"
down_revision: Union[str, None] = "20261121_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "it_open_lesson_categories",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("slug", sa.String(64), nullable=False),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("description", sa.String(240), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("slug", name="uq_it_open_lesson_categories_slug"),
        sa.UniqueConstraint("name", name="uq_it_open_lesson_categories_name"),
    )
    op.create_index("ix_it_open_lesson_categories_slug", "it_open_lesson_categories", ["slug"], unique=False)

    op.create_table(
        "it_open_lessons",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("code", sa.String(64), nullable=False),
        sa.Column(
            "category_id",
            sa.Integer(),
            sa.ForeignKey("it_open_lesson_categories.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("subtitle", sa.String(240), nullable=True),
        sa.Column("href", sa.String(500), nullable=False),
        sa.Column("open_in_new_tab", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("icon_key", sa.String(48), nullable=False, server_default="presentation"),
        sa.Column("is_builtin", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("manager_href", sa.String(255), nullable=True),
        sa.Column("manager_label", sa.String(48), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("code", name="uq_it_open_lessons_code"),
    )
    op.create_index("ix_it_open_lessons_code", "it_open_lessons", ["code"], unique=False)
    op.create_index("ix_it_open_lessons_category_id", "it_open_lessons", ["category_id"], unique=False)

    # Seed default categories and the 3 built-in interactive open lessons
    categories_table = sa.table(
        "it_open_lesson_categories",
        sa.column("slug", sa.String),
        sa.column("name", sa.String),
        sa.column("description", sa.String),
        sa.column("sort_order", sa.Integer),
        sa.column("is_active", sa.Boolean),
    )
    op.bulk_insert(
        categories_table,
        [
            {"slug": "ai", "name": "AI", "description": "人工智能与大模型互动公开课", "sort_order": 10, "is_active": True},
            {"slug": "python", "name": "Python", "description": "Python 编程与实验公开课", "sort_order": 20, "is_active": True},
            {"slug": "xbk", "name": "校本课", "description": "校本拓展与跨学科项目公开课", "sort_order": 30, "is_active": True},
            {"slug": "algorithm", "name": "算法与思维", "description": "计算思维、枚举与数据探索公开课", "sort_order": 40, "is_active": True},
        ],
    )

    conn = op.get_bind()
    rows = conn.execute(sa.text("SELECT id, slug FROM it_open_lesson_categories")).fetchall()
    cat_by_slug = {row[1]: row[0] for row in rows}

    lessons_table = sa.table(
        "it_open_lessons",
        sa.column("code", sa.String),
        sa.column("category_id", sa.Integer),
        sa.column("title", sa.String),
        sa.column("subtitle", sa.String),
        sa.column("href", sa.String),
        sa.column("open_in_new_tab", sa.Boolean),
        sa.column("icon_key", sa.String),
        sa.column("is_builtin", sa.Boolean),
        sa.column("manager_href", sa.String),
        sa.column("manager_label", sa.String),
        sa.column("sort_order", sa.Integer),
        sa.column("is_enabled", sa.Boolean),
    )
    op.bulk_insert(
        lessons_table,
        [
            {
                "code": "it_open_ai_partner",
                "category_id": cat_by_slug.get("ai"),
                "title": "召唤一名AI同学",
                "subtitle": "三维选型课堂",
                "href": "/games/ai-partner/index.html",
                "open_in_new_tab": True,
                "icon_key": "sparkles",
                "is_builtin": True,
                "manager_href": "/games/ai-partner/index.html",
                "manager_label": "打开课堂",
                "sort_order": 10,
                "is_enabled": True,
            },
            {
                "code": "it_open_knn",
                "category_id": cat_by_slug.get("ai"),
                "title": "KNN 运动习惯采集",
                "subtitle": "运动数据采集",
                "href": "/games/knn",
                "open_in_new_tab": False,
                "icon_key": "clipboard",
                "is_builtin": True,
                "manager_href": "/admin/it-technology?view=knn",
                "manager_label": "批次管理",
                "sort_order": 20,
                "is_enabled": True,
            },
            {
                "code": "it_open_lock_cracker",
                "category_id": cat_by_slug.get("algorithm"),
                "title": "密码锁破解",
                "subtitle": "枚举法实验",
                "href": "/games/lock-cracker",
                "open_in_new_tab": False,
                "icon_key": "lock",
                "is_builtin": True,
                "manager_href": "/admin/games/config",
                "manager_label": "密码配置",
                "sort_order": 30,
                "is_enabled": True,
            },
        ],
    )


def downgrade() -> None:
    op.drop_index("ix_it_open_lessons_category_id", table_name="it_open_lessons")
    op.drop_index("ix_it_open_lessons_code", table_name="it_open_lessons")
    op.drop_table("it_open_lessons")
    op.drop_index("ix_it_open_lesson_categories_slug", table_name="it_open_lesson_categories")
    op.drop_table("it_open_lesson_categories")
