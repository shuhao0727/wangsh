"""AI 智能体管理端导出接口（对话记录 / 热点问题 XLSX）。"""

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from openpyxl.styles import Alignment
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.deps import get_db, require_admin
from app.schemas.agents import ConversationExportRequest
from app.services.agents import analyze_hot_questions
from app.services.agents.assistant_answer_sanitizer import sanitize_assistant_answer
from app.utils.excel_safety import (
    create_styled_workbook,
    finalize_safe_workbook_bytes,
    fmt_excel_time,
    merge_column_range,
    sanitize_excel_text,
)

router = APIRouter()

MAX_EXPORT_MESSAGE_ROWS = 20000


def _sanitize_conversation_export_row(row: Dict[str, Any]) -> Dict[str, Any]:
    item = dict(row)
    if item.get("message_type") == "answer":
        item["content"] = sanitize_assistant_answer(item.get("content"))
    return item


def _iter_session_qa_rows(
    rows_for_session: List[Dict[str, Any]], fmt_time: Any
) -> List[tuple[str, str, str, str]]:
    """按顺序配对问答行；连续未答提问或无前导提问的回答均保留导出。"""
    qa_rows: List[tuple[str, str, str, str]] = []
    pending_q: Optional[Dict[str, Any]] = None
    for r in rows_for_session:
        mt = r.get("message_type")
        if mt == "question":
            if pending_q is not None:
                qa_rows.append((fmt_time(pending_q.get("created_at")), "", sanitize_excel_text(pending_q.get("content")), ""))
            pending_q = r
            continue
        if mt == "answer":
            if pending_q is not None:
                qa_rows.append((
                    fmt_time(pending_q.get("created_at")),
                    fmt_time(r.get("created_at")),
                    sanitize_excel_text(pending_q.get("content")),
                    sanitize_excel_text(r.get("content")),
                ))
                pending_q = None
            else:
                qa_rows.append(("", fmt_time(r.get("created_at")), "", sanitize_excel_text(r.get("content"))))
    if pending_q is not None:
        qa_rows.append((fmt_time(pending_q.get("created_at")), "", sanitize_excel_text(pending_q.get("content")), ""))
    return qa_rows


def _build_conversations_excel_bytes(items: List[Dict[str, Any]]) -> bytes:
    by_session: Dict[str, List[Dict[str, Any]]] = {}
    for r in items:
        sid = str(r.get("session_id") or "")
        if sid:
            by_session.setdefault(sid, []).append(r)

    session_order = sorted(
        by_session.keys(),
        key=lambda sid: max((row.get("created_at") for row in by_session[sid]), default=""),
        reverse=True,
    )
    header = ["智能体名称", "学生姓名", "学号", "班级", "学年", "会话ID", "开始时间", "结束时间", "问题", "回答"]
    col_widths = {"A": 18, "B": 14, "C": 14, "D": 14, "E": 10, "F": 38, "G": 22, "H": 22, "I": 60, "J": 60}
    wb, ws = create_styled_workbook("对话导出", header, col_widths, freeze_panes="G2")

    current_row = 2
    for sid in session_order:
        rows_for_session = sorted(by_session[sid], key=lambda r: (r.get("created_at"), r.get("id")))
        meta = [
            sanitize_excel_text(rows_for_session[0].get("display_agent_name")),
            sanitize_excel_text(rows_for_session[0].get("display_user_name")),
            sanitize_excel_text(rows_for_session[0].get("student_id")),
            sanitize_excel_text(rows_for_session[0].get("class_name")),
            sanitize_excel_text(rows_for_session[0].get("study_year")),
            sanitize_excel_text(sid),
        ]
        session_start_row = current_row
        for start_at, end_at, question, answer in _iter_session_qa_rows(rows_for_session, fmt_excel_time):
            ws.append([*meta, start_at, end_at, question, answer])
            current_row += 1
        merge_column_range(ws, session_start_row, current_row - 1, min_col=1, max_col=6)

    left_alignment = Alignment(vertical="center", horizontal="left", wrap_text=True)
    qa_alignment = Alignment(vertical="top", horizontal="left", wrap_text=True)
    for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=1, max_col=10):
        for cell in row:
            cell.alignment = left_alignment if cell.column <= 8 else qa_alignment

    return finalize_safe_workbook_bytes(wb)


def _build_hot_questions_excel_bytes(items: List[Dict[str, Any]]) -> bytes:
    header = ["时间桶开始", "问题总数", "参与学生数", "排名", "问题", "出现次数"]
    col_widths = {"A": 22, "B": 12, "C": 12, "D": 8, "E": 70, "F": 12}
    wb, ws = create_styled_workbook("热点问题", header, col_widths, freeze_panes="A2")

    current_row = 2
    for bucket in sorted(items, key=lambda x: x.get("bucket_start") or ""):
        bucket_start = fmt_excel_time(bucket.get("bucket_start"))
        question_count = int(bucket.get("question_count") or 0)
        unique_students = int(bucket.get("unique_students") or 0)
        top_questions = bucket.get("top_questions") or []

        start_row = current_row
        if not top_questions:
            ws.append([bucket_start, question_count, unique_students, "", "", ""])
            current_row += 1
        else:
            for idx, q in enumerate(top_questions, start=1):
                ws.append([bucket_start, question_count, unique_students, idx, sanitize_excel_text(q.get("question")), int(q.get("count") or 0)])
                current_row += 1
        merge_column_range(ws, start_row, current_row - 1, min_col=1, max_col=3)

    left_alignment = Alignment(vertical="top", horizontal="left", wrap_text=True)
    center_alignment = Alignment(vertical="center", horizontal="center", wrap_text=True)
    for row in ws.iter_rows(min_row=2, max_row=ws.max_row, min_col=1, max_col=6):
        for cell in row:
            cell.alignment = left_alignment if cell.column in (1, 5) else center_alignment

    return finalize_safe_workbook_bytes(wb)


@router.post("/admin/export/conversations")
async def export_selected_conversations_excel(
    payload: ConversationExportRequest,
    current_user: Dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    session_ids = [s for s in (payload.session_ids or []) if s]
    if not session_ids:
        raise HTTPException(status_code=400, detail="未提供 session_ids")
    if len(session_ids) > 200:
        raise HTTPException(status_code=400, detail="一次最多导出 200 个会话")

    include_archived = getattr(payload, "include_archived", True)
    archived_filter = "" if include_archived else "AND v.is_archived = FALSE"
    sql = text(
        f"""
        SELECT
            v.id,
            v.session_id,
            v.user_id,
            v.display_user_name,
            u.student_id,
            u.class_name,
            u.study_year,
            v.agent_id,
            v.display_agent_name,
            v.message_type,
            v.content,
            v.response_time_ms,
            v.created_at
        FROM v_conversations_with_deleted v
        LEFT JOIN sys_users u ON v.user_id = u.id
        WHERE session_id = ANY(:session_ids)
          {archived_filter}
        ORDER BY v.session_id ASC, v.created_at ASC, v.id ASC
        LIMIT :row_limit
        """
    )
    result = await db.execute(sql, {"session_ids": session_ids, "row_limit": MAX_EXPORT_MESSAGE_ROWS + 1})
    raw_rows = result.mappings().all()
    if len(raw_rows) > MAX_EXPORT_MESSAGE_ROWS:
        raise HTTPException(
            status_code=400,
            detail=f"单次导出消息记录超过 {MAX_EXPORT_MESSAGE_ROWS} 条上限，请减少勾选会话数后分批导出",
        )
    rows = [_sanitize_conversation_export_row(r) for r in raw_rows]
    if not rows:
        raise HTTPException(status_code=404, detail="未找到对应会话的对话记录")

    excel_bytes = await run_in_threadpool(_build_conversations_excel_bytes, rows)
    filename = f"conversations_export_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.xlsx"
    return Response(
        content=excel_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/admin/export/hot-questions")
async def export_hot_questions_excel(
    agent_id: int = Query(..., ge=1, description="智能体ID"),
    start_at: Optional[datetime] = Query(None, description="开始时间(ISO)"),
    end_at: Optional[datetime] = Query(None, description="结束时间(ISO)"),
    bucket_seconds: int = Query(60, ge=30, le=900, description="时间桶(秒)，如60/180"),
    top_n: int = Query(10, ge=1, le=50, description="每个时间桶返回TopN问题"),
    current_user: Dict[str, Any] = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    effective_end = end_at or now
    effective_start = start_at or (effective_end - timedelta(hours=1))
    rows = await analyze_hot_questions(
        db,
        agent_id=agent_id,
        start_at=effective_start,
        end_at=effective_end,
        bucket_seconds=bucket_seconds,
        top_n=top_n,
    )
    excel_bytes = await run_in_threadpool(_build_hot_questions_excel_bytes, rows)
    filename = f"hot_questions_export_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.xlsx"
    return Response(
        content=excel_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
