"""add xbk_students.status and drop legacy 4-col selection unique constraint

Revision ID: 20261208_0001
Revises: 20261206_0001
Create Date: 2026-12-08T00:00:00+08:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261208_0001"
down_revision: Union[str, None] = "20261206_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_STUDENT_STATUS_VALUES = "status IN ('active', 'suspended', 'exempt')"
_LEGACY_SELECTION_UNIQUE = "uq_xbk_selections_year_term_student_no_course_code"


def _backfill_legacy_sentinel_statuses(bind: sa.engine.Connection) -> None:
    """将历史遗留的 休学/免修 特殊选课行回填为学生状态，并软删除对应选课行。"""
    for sentinel, target_status in (("休学", "suspended"), ("免修", "exempt")):
        bind.execute(
            sa.text(
                """
                UPDATE xbk_students
                SET status = :target_status
                WHERE is_deleted = FALSE
                  AND EXISTS (
                    SELECT 1 FROM xbk_selections s
                    WHERE s.is_deleted = FALSE
                      AND s.year = xbk_students.year
                      AND s.term = xbk_students.term
                      AND s.student_no = xbk_students.student_no
                      AND s.course_code = :sentinel
                  )
                """
            ),
            {"target_status": target_status, "sentinel": sentinel},
        )
    bind.execute(
        sa.text(
            """
            UPDATE xbk_selections
            SET is_deleted = TRUE
            WHERE is_deleted = FALSE
              AND course_code IN ('休学', '免修')
            """
        )
    )


def upgrade() -> None:
    bind = op.get_bind()
    op.add_column(
        "xbk_students",
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default="active",
            comment="学生选课状态（active=正常/suspended=休学/exempt=免修）",
        ),
    )
    with op.batch_alter_table("xbk_students") as batch_op:
        batch_op.create_check_constraint(
            "ck_xbk_students_status",
            _STUDENT_STATUS_VALUES,
        )
    _backfill_legacy_sentinel_statuses(bind)
    if bind.dialect.name == "postgresql":
        partial_idx = bind.execute(
            sa.text(
                """
                SELECT 1 FROM pg_indexes
                WHERE schemaname = current_schema()
                  AND tablename = 'xbk_selections'
                  AND indexname = 'uq_xbk_selections_active_period_student'
                LIMIT 1
                """
            )
        ).scalar_one_or_none()
        if partial_idx is None:
            raise RuntimeError(
                "Missing partial unique index uq_xbk_selections_active_period_student; aborting drop of legacy unique constraint"
            )
    with op.batch_alter_table("xbk_selections") as batch_op:
        batch_op.drop_constraint(_LEGACY_SELECTION_UNIQUE, type_="unique")


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("LOCK TABLE xbk_selections IN SHARE ROW EXCLUSIVE MODE"))
    non_active = int(
        bind.execute(
            sa.text("SELECT COUNT(*) FROM xbk_students WHERE status <> 'active'")
        ).scalar_one()
        or 0
    )
    if non_active > 0:
        raise RuntimeError(
            f"Cannot downgrade xbk_students.status: {non_active} non-active (suspended/exempt) rows exist"
        )
    duplicates = list(
        bind.execute(
            sa.text(
                """
                SELECT year, term, student_no, course_code, COUNT(*) AS row_count
                FROM xbk_selections
                GROUP BY year, term, student_no, course_code
                HAVING COUNT(*) > 1
                ORDER BY year, term, student_no, course_code
                LIMIT 20
                """
            )
        ).mappings()
    )
    if duplicates:
        summary = "; ".join(
            f"{row['year']}/{row['term']}/{row['student_no']}/{row['course_code']}={row['row_count']}"
            for row in duplicates
        )
        raise RuntimeError(
            "Cannot restore legacy unique constraint "
            f"{_LEGACY_SELECTION_UNIQUE}; duplicate rows exist (up to 20 shown): {summary}"
        )

    with op.batch_alter_table("xbk_selections") as batch_op:
        batch_op.create_unique_constraint(
            _LEGACY_SELECTION_UNIQUE,
            ["year", "term", "student_no", "course_code"],
        )
    with op.batch_alter_table("xbk_students") as batch_op:
        batch_op.drop_constraint("ck_xbk_students_status", type_="check")
        batch_op.drop_column("status")
