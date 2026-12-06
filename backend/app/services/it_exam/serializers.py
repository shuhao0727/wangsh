"""信息技术会考 — 题目序列化、开关检查与 AI 阅卷配置"""

import copy
import re
from types import SimpleNamespace
from typing import Any, Optional

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agents import AIAgent
from app.models.core import FeatureFlag
from app.models.it.exam import ItExamKnowledgePoint, ItExamQuestion
from app.services.it_exam.text_cleaner import clean_question_stem

EXAM_CONFIG_FLAG_KEY = "it_exam_config"
EXAM_ENABLED_FLAG_KEY = "it_exam_enabled"
SEED_META_RUBRIC_KEY = "_seed_meta"


def strip_internal_rubric_meta(rubric: Any) -> Any:
    if not isinstance(rubric, dict) or SEED_META_RUBRIC_KEY not in rubric:
        return copy.deepcopy(rubric)
    cleaned = {k: copy.deepcopy(v) for k, v in rubric.items() if k != SEED_META_RUBRIC_KEY}
    return cleaned or None

DEFAULT_ABCD_OPTIONS = [
    {"label": "A", "text": "选项 A"},
    {"label": "B", "text": "选项 B"},
    {"label": "C", "text": "选项 C"},
    {"label": "D", "text": "选项 D"},
]


def _extract_blank_labels(code_template: Optional[str], answer_json: Any) -> list[str]:
    if isinstance(answer_json, dict) and isinstance(answer_json.get("blanks"), list):
        return [str(b.get("label", "①")) for b in answer_json["blanks"]]
    if not code_template:
        return []
    non_comment = "\n".join(
        ln for ln in code_template.splitlines() if not ln.lstrip().startswith("#")
    )
    markers = ("①", "②", "③", "④", "⑤")
    found = [m for m in markers if m in non_comment] or [m for m in markers if m in code_template]
    return found


def _normalize_option_list(raw_opts: Any) -> list[dict[str, str]]:
    if not isinstance(raw_opts, list) or not raw_opts:
        return [dict(o) for o in DEFAULT_ABCD_OPTIONS]
    cleaned = [
        {"label": str(o.get("label", "")).strip(), "text": str(o.get("text", ""))}
        for o in raw_opts
        if isinstance(o, dict) and o.get("label")
    ]
    return cleaned or [dict(o) for o in DEFAULT_ABCD_OPTIONS]


def _serialize_public_sub_question(sub: dict) -> dict:
    st = sub.get("type", "single")
    sub_opts = _normalize_option_list(sub.get("options")) if st in ("single", "multiple") else []
    ans_val = sub.get("answer")
    default_blanks = len(ans_val) if st == "fill" and isinstance(ans_val, list) else 1
    blank_count = int(sub.get("blank_count") or default_blanks)
    return {
        "sub_number": sub.get("sub_number"),
        "type": st,
        "score": sub.get("score", 4),
        "stem": sub.get("stem", ""),
        "options": sub_opts,
        "blank_count": max(1, blank_count),
        "knowledge_point": sub.get("knowledge_point"),
    }


def _normalize_public_options(q: ItExamQuestion) -> Any:
    opts = q.options_json
    if q.section_type == "comprehensive" or q.question_type == "composite":
        raw_list = opts if isinstance(opts, list) else []
        return [_serialize_public_sub_question(s) for s in raw_list if isinstance(s, dict)]
    if q.section_type == "choice":
        return _normalize_option_list(opts)
    return opts


def to_public_question(q: ItExamQuestion) -> dict:
    """将母题转换为学生做题视图（隐藏标准答案、解析与系统采分维度，确保选项结构安全规范）"""
    return {
        "id": q.id,
        "section_type": q.section_type,
        "question_type": q.question_type,
        "title": q.title,
        "knowledge_tag": q.knowledge_tag,
        "difficulty": q.difficulty,
        "score": q.score,
        "stem_md": clean_question_stem(q.stem_md, q.question_type, q.asset_filename),
        "code_template": q.code_template,
        "options_json": _normalize_public_options(q),
        "source_refs": q.source_refs or [],
        "appear_count": q.appear_count or 1,
        "asset_filename": q.asset_filename,
        "has_asset": bool(getattr(q, "has_asset", False) or (q.asset_blob_b64 and q.asset_filename)),
        "blank_labels": _extract_blank_labels(q.code_template, q.answer_json),
    }


def serialize_question_snapshot(q: Any) -> dict[str, Any]:
    """冻结开考时刻的完整母题快照，确保后续改题或删题不影响已发出答卷与历史复盘"""
    return {
        "id": int(q.id),
        "section_type": q.section_type,
        "question_type": q.question_type,
        "title": q.title,
        "knowledge_tag": q.knowledge_tag,
        "difficulty": int(q.difficulty or 2),
        "score": int(q.score or 0),
        "stem_md": q.stem_md,
        "code_template": q.code_template,
        "options_json": copy.deepcopy(q.options_json),
        "answer_json": copy.deepcopy(q.answer_json),
        "grading_rubric_json": strip_internal_rubric_meta(q.grading_rubric_json),
        "analysis_md": q.analysis_md,
        "source_refs": list(q.source_refs or []),
        "appear_count": int(q.appear_count or 1),
        "asset_filename": q.asset_filename,
        "asset_blob_b64": q.asset_blob_b64 if q.question_type in ("op_excel", "op_access") else None,
        "has_asset": bool(getattr(q, "has_asset", False) or (q.asset_blob_b64 and q.asset_filename)),
    }


def extract_snapshot_question_ids(snapshot: Any) -> list[int]:
    """兼容旧版 [id, ...] 与新版 [snapshot_dict, ...] 两种答卷快照格式"""
    if not isinstance(snapshot, list):
        return []
    ids: list[int] = []
    for item in snapshot:
        if isinstance(item, dict) and item.get("id") is not None:
            ids.append(int(item["id"]))
        elif isinstance(item, int):
            ids.append(item)
    return ids


def hydrate_snapshot_question(item: dict[str, Any]) -> SimpleNamespace:
    return SimpleNamespace(
        id=int(item["id"]),
        section_type=item.get("section_type", "choice"),
        question_type=item.get("question_type", "single"),
        title=item.get("title", ""),
        knowledge_tag=item.get("knowledge_tag"),
        difficulty=int(item.get("difficulty") or 2),
        score=int(item.get("score") or 0),
        stem_md=item.get("stem_md", ""),
        code_template=item.get("code_template"),
        options_json=copy.deepcopy(item.get("options_json")),
        answer_json=copy.deepcopy(item.get("answer_json")),
        grading_rubric_json=copy.deepcopy(item.get("grading_rubric_json")),
        analysis_md=item.get("analysis_md"),
        source_refs=list(item.get("source_refs") or []),
        appear_count=int(item.get("appear_count") or 1),
        asset_filename=item.get("asset_filename"),
        asset_blob_b64=item.get("asset_blob_b64"),
        has_asset=bool(item.get("has_asset")),
        is_active=True,
    )


async def _backfill_attempt_questions(
    db: AsyncSession,
    by_id: dict[int, Any],
    legacy_ids: list[int],
    *,
    include_assets: bool = True,
) -> None:
    missing_asset_ids = (
        [
            qid
            for qid, q in by_id.items()
            if getattr(q, "question_type", None) in ("op_excel", "op_access")
            and getattr(q, "has_asset", False)
            and not getattr(q, "asset_blob_b64", None)
        ]
        if include_assets
        else []
    )
    fetch_ids = sorted(set(legacy_ids) | set(missing_asset_ids))
    if not fetch_ids:
        return
    legacy_set = set(legacy_ids)
    db_rows = (await db.scalars(select(ItExamQuestion).where(ItExamQuestion.id.in_(fetch_ids)))).all()
    for q in db_rows:
        if q.id in legacy_set:
            by_id[q.id] = q
        elif q.id in by_id and not getattr(by_id[q.id], "asset_blob_b64", None):
            by_id[q.id].asset_blob_b64 = q.asset_blob_b64


async def load_attempt_questions(
    db: AsyncSession,
    snapshot: Any,
    *,
    include_assets: bool = True,
) -> tuple[list[int], dict[int, Any]]:
    """优先从答卷冻结快照还原题目，仅对历史纯 ID 快照或显式需要素材时回查数据库"""
    q_ids: list[int] = []
    by_id: dict[int, Any] = {}
    legacy_ids: list[int] = []
    for item in (snapshot or []) if isinstance(snapshot, list) else []:
        if isinstance(item, dict) and item.get("id") is not None:
            qid = int(item["id"])
            q_ids.append(qid)
            by_id[qid] = hydrate_snapshot_question(item)
        elif isinstance(item, int):
            q_ids.append(item)
            legacy_ids.append(item)
    await _backfill_attempt_questions(db, by_id, legacy_ids, include_assets=include_assets)
    return q_ids, by_id


def strip_internal_grade_fields(grade: Any) -> Any:
    if not isinstance(grade, dict):
        return grade
    return {k: v for k, v in grade.items() if not str(k).startswith("_")}


def build_mock_blind_office_receipt(q: Any, filename: str) -> dict[str, Any]:
    return {
        "question_id": q.id,
        "section_type": "operation",
        "question_type": q.question_type,
        "earned_score": 0,
        "max_score": q.score,
        "is_correct": False,
        "step_results": [],
        "feedback": f"作答文件《{filename}》已上传并完成核验记录（得分与采分点将在交卷后统一揭晓）。",
        "analysis_md": "",
        "knowledge_tag": q.knowledge_tag,
        "mock_blind_recorded": True,
        "uploaded_filename": filename,
    }


def _count_theory_kp(kp: ItExamKnowledgePoint, rows: list[Any]) -> tuple[int, int]:
    kw_title = (kp.title or "").strip()
    kw_mod = (kp.module_name or "").strip()
    tot = 0
    ch = 0
    for sec, _qt, tag, c in rows:
        if not tag:
            continue
        if (kw_title and kw_title in tag) or (kw_mod and kw_mod in tag):
            cnt = int(c or 0)
            tot += cnt
            ch += cnt if sec == "choice" else 0
    return tot, ch


def _count_one_kp(kp: ItExamKnowledgePoint, rows: list[Any]) -> tuple[int, int]:
    if kp.category == "python":
        return sum(int(c or 0) for _sec, qt, _tag, c in rows if qt == "op_python"), 0
    if kp.category == "office":
        return sum(int(c or 0) for _sec, qt, _tag, c in rows if qt in ("op_excel", "op_access")), 0
    return _count_theory_kp(kp, rows)


async def compute_kp_question_counts(
    db: AsyncSession, kps: list[ItExamKnowledgePoint]
) -> tuple[dict[int, int], dict[int, int]]:
    """统计各常考知识点的总关联母题数与选择题专属题数"""
    rows = (
        await db.execute(
            select(
                ItExamQuestion.section_type,
                ItExamQuestion.question_type,
                ItExamQuestion.knowledge_tag,
                func.count(ItExamQuestion.id),
            )
            .where(ItExamQuestion.is_active.is_(True))
            .group_by(
                ItExamQuestion.section_type,
                ItExamQuestion.question_type,
                ItExamQuestion.knowledge_tag,
            )
        )
    ).all()

    total_counts: dict[int, int] = {}
    choice_counts: dict[int, int] = {}
    for kp in kps:
        tot, ch = _count_one_kp(kp, rows)
        total_counts[kp.id] = tot
        choice_counts[kp.id] = ch
    return total_counts, choice_counts


def to_admin_question(q: ItExamQuestion) -> dict:
    base = to_public_question(q)
    base.update(
        {
            "content_hash": q.content_hash,
            "options_json": q.options_json,
            "answer_json": q.answer_json,
            "grading_rubric_json": strip_internal_rubric_meta(q.grading_rubric_json),
            "analysis_md": q.analysis_md,
            "is_active": q.is_active,
            "created_at": q.created_at,
        }
    )
    return base


async def ensure_exam_enabled(db: AsyncSession) -> None:
    """检查前台信息技术会考功能开关是否启用"""
    flag = await db.scalar(select(FeatureFlag).where(FeatureFlag.key == EXAM_ENABLED_FLAG_KEY))
    if flag and isinstance(flag.value, dict) and flag.value.get("enabled") is False:
        raise HTTPException(status_code=403, detail="信息技术会考模块暂未开放")


def natural_class_sort_key(item: dict[str, str]) -> tuple:
    """按学年倒序 + 班级中的数字自然排序（高一(2)班 排在 高一(11)班 之前）。"""
    year = item.get("study_year") or ""
    year_num = int(year) if year.isdigit() else -1
    parts = [
        (0, int(tok)) if tok.isdigit() else (1, tok)
        for tok in re.split(r"(\d+)", item.get("class_name") or "")
        if tok
    ]
    return (-year_num, year == "", parts)


async def load_student_class_filters(db: AsyncSession) -> tuple[list[dict], list[str]]:
    """仅读取「用户管理」中可见（未删除）学生的真实学年与班级，并按学年倒序 + 班级数字自然排序。"""
    from app.models.core import User

    rows = (
        await db.execute(
            select(User.study_year, User.class_name)
            .where(
                User.class_name.is_not(None),
                User.class_name != "",
                User.role_code == "student",
                User.is_deleted.is_(False),
            )
            .distinct()
        )
    ).all()
    classes = sorted(
        [
            {"study_year": (r[0] or "").strip(), "class_name": (r[1] or "").strip()}
            for r in rows
            if (r[1] or "").strip()
        ],
        key=natural_class_sort_key,
    )
    years = sorted({c["study_year"] for c in classes if c["study_year"]}, reverse=True)
    return classes, years


async def get_exam_config(db: AsyncSession) -> dict:
    """获取信息技术会考的 AI 阅卷智能体配置与可用智能体列表（含前台隐藏的后台专用智能体）。"""
    flag = await db.scalar(select(FeatureFlag).where(FeatureFlag.key == EXAM_CONFIG_FLAG_KEY))
    val = (flag.value if flag and isinstance(flag.value, dict) else {}) or {}
    agent_id = val.get("agent_id")
    enable_ai = val.get("enable_ai_grading", True)

    agents = (
        await db.scalars(
            select(AIAgent)
            .where(
                AIAgent.is_deleted.is_(False),
                AIAgent.deleted_at.is_(None),
            )
            .order_by(AIAgent.is_active.desc(), AIAgent.id.asc())
        )
    ).all()

    agent_items = [
        {
            "id": a.id,
            "name": a.name,
            "agent_type": a.agent_type,
            "model_name": a.model_name,
            "is_active": bool(a.is_active),
        }
        for a in agents
    ]
    bound_agent = next((a for a in agent_items if a["id"] == agent_id), None)
    return {
        "agent_id": agent_id,
        "enable_ai_grading": bool(enable_ai),
        "bound_agent": bound_agent,
        "available_agents": agent_items,
    }


async def save_exam_config(db: AsyncSession, agent_id: Optional[int], enable_ai_grading: bool) -> dict:
    flag = await db.scalar(select(FeatureFlag).where(FeatureFlag.key == EXAM_CONFIG_FLAG_KEY))
    new_val = {"agent_id": agent_id, "enable_ai_grading": bool(enable_ai_grading)}
    if flag:
        flag.value = new_val
    else:
        db.add(FeatureFlag(key=EXAM_CONFIG_FLAG_KEY, value=new_val))
    await db.commit()
    return await get_exam_config(db)


async def get_active_grading_agent_id(db: AsyncSession) -> Optional[int]:
    cfg = await get_exam_config(db)
    if not cfg.get("enable_ai_grading"):
        return None
    if cfg.get("agent_id") and cfg.get("bound_agent"):
        return int(cfg["agent_id"])
    return None
