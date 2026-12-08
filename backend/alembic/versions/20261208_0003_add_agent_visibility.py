"""Add visibility column to znt_agents for student vs backend_only separation.

Revision ID: 20261208_0003
Revises: 20261208_0002
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261208_0003"
down_revision: Union[str, None] = "20261208_0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "znt_agents",
        sa.Column(
            "visibility",
            sa.String(length=24),
            nullable=False,
            server_default="student",
            comment="可见性范围: student(学生可见)/backend_only(仅后台复用)",
        ),
    )
    op.execute(sa.text("UPDATE znt_agents SET visibility = 'backend_only' WHERE is_active = FALSE"))
    op.create_index("ix_znt_agents_visibility", "znt_agents", ["visibility"])


def downgrade() -> None:
    op.drop_index("ix_znt_agents_visibility", table_name="znt_agents")
    op.drop_column("znt_agents", "visibility")
