"""Add hosted open-lesson package fields and generic relay batch/submission tables.

Revision ID: 20261206_0001
Revises: 20261202_0001
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "20261206_0001"
down_revision: Union[str, None] = "20261202_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "it_open_lessons",
        sa.Column("lesson_type", sa.String(24), nullable=False, server_default="link"),
    )
    op.add_column(
        "it_open_lessons",
        sa.Column("package_version", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "it_open_lessons",
        sa.Column("student_entry", sa.String(255), nullable=True),
    )
    op.add_column(
        "it_open_lessons",
        sa.Column("teacher_entry", sa.String(255), nullable=True),
    )
    op.add_column(
        "it_open_lessons",
        sa.Column("tutor_agent_id", sa.Integer(), nullable=True),
    )
    op.add_column(
        "it_open_lessons",
        sa.Column("active_batch_id", sa.Integer(), nullable=True),
    )

    json_type = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")

    op.create_table(
        "it_open_lesson_batches",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "lesson_id",
            sa.Integer(),
            sa.ForeignKey("it_open_lessons.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("label", sa.String(120), nullable=False, server_default="默认场次"),
        sa.Column("state_json", json_type, nullable=False, server_default=sa.text("'{}'")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_it_open_lesson_batches_lesson_id", "it_open_lesson_batches", ["lesson_id"], unique=False)

    op.create_table(
        "it_open_lesson_submissions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "batch_id",
            sa.Integer(),
            sa.ForeignKey("it_open_lesson_batches.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("client_id", sa.String(64), nullable=True),
        sa.Column("student_name", sa.String(80), nullable=True),
        sa.Column("payload_json", json_type, nullable=False, server_default=sa.text("'{}'")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_it_open_lesson_submissions_batch_id", "it_open_lesson_submissions", ["batch_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_it_open_lesson_submissions_batch_id", table_name="it_open_lesson_submissions")
    op.drop_table("it_open_lesson_submissions")
    op.drop_index("ix_it_open_lesson_batches_lesson_id", table_name="it_open_lesson_batches")
    op.drop_table("it_open_lesson_batches")

    op.drop_column("it_open_lessons", "active_batch_id")
    op.drop_column("it_open_lessons", "tutor_agent_id")
    op.drop_column("it_open_lessons", "teacher_entry")
    op.drop_column("it_open_lessons", "student_entry")
    op.drop_column("it_open_lessons", "package_version")
    op.drop_column("it_open_lessons", "lesson_type")
