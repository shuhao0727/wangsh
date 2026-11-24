"""Add IT high school exam question bank, knowledge points, papers, attempts, and mastery tables.

Revision ID: 20261121_0001
Revises: 20261026_0001
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261121_0001"
down_revision: Union[str, None] = "20261026_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "it_exam_knowledge_points",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("code", sa.String(64), nullable=False),
        sa.Column("module_name", sa.String(120), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("category", sa.String(32), nullable=False, server_default="theory"),
        sa.Column("summary_md", sa.Text(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("code", name="uq_it_exam_knowledge_points_code"),
    )
    op.create_index("ix_it_exam_knowledge_points_code", "it_exam_knowledge_points", ["code"], unique=False)

    op.create_table(
        "it_exam_questions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("section_type", sa.String(32), nullable=False),
        sa.Column("question_type", sa.String(32), nullable=False),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("title", sa.String(240), nullable=False),
        sa.Column("knowledge_tag", sa.String(160), nullable=True),
        sa.Column("difficulty", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("score", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("stem_md", sa.Text(), nullable=False),
        sa.Column("code_template", sa.Text(), nullable=True),
        sa.Column("options_json", sa.JSON(), nullable=True),
        sa.Column("answer_json", sa.JSON(), nullable=False),
        sa.Column("grading_rubric_json", sa.JSON(), nullable=True),
        sa.Column("analysis_md", sa.Text(), nullable=True),
        sa.Column("source_refs", sa.JSON(), nullable=False),
        sa.Column("appear_count", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("asset_filename", sa.String(160), nullable=True),
        sa.Column("asset_blob_b64", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("content_hash", name="uq_it_exam_questions_content_hash"),
    )
    op.create_index("ix_it_exam_questions_section_type", "it_exam_questions", ["section_type"], unique=False)
    op.create_index("ix_it_exam_questions_knowledge_tag", "it_exam_questions", ["knowledge_tag"], unique=False)

    op.create_table(
        "it_exam_papers",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("code", sa.String(64), nullable=False),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("year_label", sa.String(32), nullable=False, server_default="2026汇编"),
        sa.Column("duration_minutes", sa.Integer(), nullable=False, server_default="45"),
        sa.Column("total_score", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("question_ids_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("code", name="uq_it_exam_papers_code"),
    )
    op.create_index("ix_it_exam_papers_code", "it_exam_papers", ["code"], unique=False)

    op.create_table(
        "it_exam_attempts",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("sys_users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("mode", sa.String(32), nullable=False),
        sa.Column("paper_code", sa.String(64), nullable=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("status", sa.String(24), nullable=False, server_default="in_progress"),
        sa.Column("total_score", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("earned_score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("questions_snapshot_json", sa.JSON(), nullable=False),
        sa.Column("answers_json", sa.JSON(), nullable=True),
        sa.Column("ai_summary", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_it_exam_attempts_user_id", "it_exam_attempts", ["user_id"], unique=False)

    op.create_table(
        "it_exam_student_mastery",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("sys_users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("question_id", sa.Integer(), sa.ForeignKey("it_exam_questions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("knowledge_tag", sa.String(160), nullable=True),
        sa.Column("section_type", sa.String(32), nullable=False),
        sa.Column("attempt_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("correct_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("wrong_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_score", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_score", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("is_wrong_book", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("last_feedback", sa.Text(), nullable=True),
        sa.Column("last_practiced_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", "question_id", name="uq_it_exam_mastery_user_question"),
    )
    op.create_index("ix_it_exam_student_mastery_user_id", "it_exam_student_mastery", ["user_id"], unique=False)
    op.create_index("ix_it_exam_student_mastery_question_id", "it_exam_student_mastery", ["question_id"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_it_exam_student_mastery_question_id", table_name="it_exam_student_mastery")
    op.drop_index("ix_it_exam_student_mastery_user_id", table_name="it_exam_student_mastery")
    op.drop_table("it_exam_student_mastery")
    op.drop_index("ix_it_exam_attempts_user_id", table_name="it_exam_attempts")
    op.drop_table("it_exam_attempts")
    op.drop_index("ix_it_exam_papers_code", table_name="it_exam_papers")
    op.drop_table("it_exam_papers")
    op.drop_index("ix_it_exam_questions_knowledge_tag", table_name="it_exam_questions")
    op.drop_index("ix_it_exam_questions_section_type", table_name="it_exam_questions")
    op.drop_table("it_exam_questions")
    op.drop_index("ix_it_exam_knowledge_points_code", table_name="it_exam_knowledge_points")
    op.drop_table("it_exam_knowledge_points")
