"""信息技术会考题库与智能阅卷系统 — 统一服务门面（向后兼容导出）"""

from app.services.it_exam.admin_service import (
    append_accepted_answer,
    delete_admin_question,
    export_admin_analytics_excel,
    get_admin_analytics,
    list_admin_knowledge_points,
    list_admin_questions,
    update_knowledge_point,
    upsert_admin_question,
)
from app.services.it_exam.attempts import (
    check_single_question,
    get_attempt_detail,
    get_student_records,
    grade_office_upload,
    resolve_wrong_book_item,
    submit_attempt,
)
from app.services.it_exam.practice import (
    discard_active_attempt,
    draw_practice_or_exam,
    get_active_attempt,
    get_overview,
    get_question_asset,
    save_attempt_draft,
)
from app.services.it_exam.seed_sync import SEED_FILE, ensure_seeded
from app.services.it_exam.serializers import (
    DEFAULT_ABCD_OPTIONS,
    EXAM_CONFIG_FLAG_KEY,
    EXAM_ENABLED_FLAG_KEY,
    ensure_exam_enabled,
    get_active_grading_agent_id,
    get_exam_config,
    save_exam_config,
    to_admin_question,
    to_public_question,
)

__all__ = [
    "DEFAULT_ABCD_OPTIONS",
    "EXAM_CONFIG_FLAG_KEY",
    "EXAM_ENABLED_FLAG_KEY",
    "SEED_FILE",
    "append_accepted_answer",
    "check_single_question",
    "delete_admin_question",
    "discard_active_attempt",
    "draw_practice_or_exam",
    "ensure_exam_enabled",
    "ensure_seeded",
    "export_admin_analytics_excel",
    "get_active_attempt",
    "get_active_grading_agent_id",
    "get_admin_analytics",
    "get_attempt_detail",
    "get_exam_config",
    "get_overview",
    "get_question_asset",
    "get_student_records",
    "grade_office_upload",
    "list_admin_knowledge_points",
    "list_admin_questions",
    "resolve_wrong_book_item",
    "save_attempt_draft",
    "save_exam_config",
    "submit_attempt",
    "to_admin_question",
    "to_public_question",
    "update_knowledge_point",
    "upsert_admin_question",
]
