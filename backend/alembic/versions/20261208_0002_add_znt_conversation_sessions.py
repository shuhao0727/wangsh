"""Add znt_conversation_sessions header table and backfill existing sessions.

Revision ID: 20261208_0002
Revises: 20261208_0001
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261208_0002"
down_revision: Union[str, None] = "20261208_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "znt_conversation_sessions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("session_id", sa.String(100), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("sys_users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("user_name", sa.String(100), nullable=True),
        sa.Column("agent_id", sa.Integer(), sa.ForeignKey("znt_agents.id", ondelete="SET NULL"), nullable=True),
        sa.Column("agent_name", sa.String(200), nullable=True),
        sa.Column("model_name", sa.String(100), nullable=True),
        sa.Column("first_question", sa.Text(), nullable=True),
        sa.Column("last_question", sa.Text(), nullable=True),
        sa.Column("last_answer", sa.Text(), nullable=True),
        sa.Column("turns", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(24), nullable=False, server_default="completed"),
        sa.Column("response_time_ms", sa.Integer(), nullable=True),
        sa.Column("prompt_tokens", sa.Integer(), nullable=True),
        sa.Column("completion_tokens", sa.Integer(), nullable=True),
        sa.Column("dify_conversation_id", sa.String(120), nullable=True),
        sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", "session_id", name="uq_znt_conv_sessions_user_session"),
        comment="智能体对话会话头表（首末轮摘要与归属索引）",
    )
    op.create_index("ix_znt_conv_sessions_session_id", "znt_conversation_sessions", ["session_id"])
    op.create_index(
        "ix_znt_conv_sessions_user_last",
        "znt_conversation_sessions",
        ["user_id", "is_archived", "last_message_at"],
    )
    op.create_index(
        "ix_znt_conv_sessions_agent_last",
        "znt_conversation_sessions",
        ["agent_id", "is_archived", "last_message_at"],
    )
    op.create_index(
        "ix_znt_conv_sessions_last_msg",
        "znt_conversation_sessions",
        ["is_archived", "last_message_at"],
    )

    op.execute(
        """
        WITH ranked AS (
            SELECT
                c.id,
                c.session_id,
                c.user_id,
                c.user_name,
                c.agent_id,
                c.agent_name,
                c.message_type,
                c.content,
                c.response_time_ms,
                c.is_archived,
                c.archived_at,
                c.created_at,
                ROW_NUMBER() OVER (
                    PARTITION BY c.user_id, c.session_id
                    ORDER BY
                        CASE WHEN c.message_type = 'question' THEN 0 ELSE 1 END,
                        c.created_at ASC,
                        c.id ASC
                ) AS q_asc_rn,
                ROW_NUMBER() OVER (
                    PARTITION BY c.user_id, c.session_id
                    ORDER BY
                        CASE WHEN c.message_type = 'question' THEN 0 ELSE 1 END,
                        c.created_at DESC,
                        c.id DESC
                ) AS q_desc_rn,
                ROW_NUMBER() OVER (
                    PARTITION BY c.user_id, c.session_id
                    ORDER BY
                        CASE WHEN c.message_type = 'answer' THEN 0 ELSE 1 END,
                        c.created_at DESC,
                        c.id DESC
                ) AS a_desc_rn,
                ROW_NUMBER() OVER (
                    PARTITION BY c.user_id, c.session_id
                    ORDER BY c.created_at DESC, c.id DESC
                ) AS msg_desc_rn
            FROM znt_conversations c
            WHERE c.session_id IS NOT NULL
              AND BTRIM(c.session_id) <> ''
        )
        INSERT INTO znt_conversation_sessions (
            session_id,
            user_id,
            user_name,
            agent_id,
            agent_name,
            model_name,
            first_question,
            last_question,
            last_answer,
            turns,
            status,
            response_time_ms,
            prompt_tokens,
            completion_tokens,
            dify_conversation_id,
            is_archived,
            archived_at,
            created_at,
            last_message_at
        )
        SELECT
            session_id,
            user_id,
            MAX(CASE WHEN msg_desc_rn = 1 THEN user_name END) AS user_name,
            MAX(CASE WHEN msg_desc_rn = 1 THEN agent_id END) AS agent_id,
            MAX(CASE WHEN msg_desc_rn = 1 THEN agent_name END) AS agent_name,
            NULL AS model_name,
            MAX(CASE WHEN message_type = 'question' AND q_asc_rn = 1 THEN content END) AS first_question,
            MAX(CASE WHEN message_type = 'question' AND q_desc_rn = 1 THEN content END) AS last_question,
            MAX(CASE WHEN message_type = 'answer' AND a_desc_rn = 1 THEN content END) AS last_answer,
            SUM(CASE WHEN message_type = 'question' THEN 1 ELSE 0 END) AS turns,
            'completed' AS status,
            MAX(CASE WHEN msg_desc_rn = 1 THEN response_time_ms END) AS response_time_ms,
            NULL AS prompt_tokens,
            NULL AS completion_tokens,
            NULL AS dify_conversation_id,
            BOOL_AND(is_archived) AS is_archived,
            CASE WHEN BOOL_AND(is_archived) THEN MAX(archived_at) ELSE NULL END AS archived_at,
            MIN(created_at) AS created_at,
            MAX(created_at) AS last_message_at
        FROM ranked
        GROUP BY user_id, session_id
        """
    )


def downgrade() -> None:
    op.drop_index("ix_znt_conv_sessions_last_msg", table_name="znt_conversation_sessions")
    op.drop_index("ix_znt_conv_sessions_agent_last", table_name="znt_conversation_sessions")
    op.drop_index("ix_znt_conv_sessions_user_last", table_name="znt_conversation_sessions")
    op.drop_index("ix_znt_conv_sessions_session_id", table_name="znt_conversation_sessions")
    op.drop_table("znt_conversation_sessions")
