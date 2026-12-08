from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from xml.etree import ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile

import asyncio
import pytest
from fastapi import HTTPException
from openpyxl import Workbook, load_workbook

import app.api.endpoints.agents.ai_agents.export as export_api
from app.schemas.agents import ConversationExportRequest
from app.utils.excel_safety import (
    EXCEL_MAX_CELL_LENGTH,
    force_text_workbook,
    sanitize_excel_text,
)

NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def test_force_text_workbook_prevents_formula_cells():
    wb = Workbook()
    ws = wb.active
    for value in [
        '=HYPERLINK("http://example.com")',
        "=1+1",
        "+1+1",
        "-1+1",
        "@SUM(A1:A2)",
        "正常文本",
    ]:
        ws.append([value])

    force_text_workbook(wb)
    buffer = BytesIO()
    wb.save(buffer)
    content = buffer.getvalue()

    with ZipFile(BytesIO(content)) as archive:
        sheet_name = next(
            name for name in archive.namelist()
            if name.startswith("xl/worksheets/sheet") and name.endswith(".xml")
        )
        root = ET.fromstring(archive.read(sheet_name))
        assert not root.findall(".//s:c/s:f", NS)
        for cell in root.findall(".//s:c", NS):
            assert cell.get("t") not in {"f", "e", "str"}

    loaded = load_workbook(BytesIO(content), data_only=False)
    for row in loaded.active.iter_rows():
        for cell in row:
            if isinstance(cell.value, str):
                assert cell.data_type == "s"
                assert cell.number_format == "@"


def test_exports_call_force_text_workbook_before_saving():
    backend = Path(__file__).resolve().parents[2]
    export_service = (backend / "app/services/assessment/export_service.py").read_text(encoding="utf-8")
    assert export_service.count("force_text_workbook(wb)") == export_service.count("wb.save(")
    assert export_service.index("force_text_workbook(wb)") < export_service.rindex("wb.save(")

    safety_src = (backend / "app/utils/excel_safety.py").read_text(encoding="utf-8")
    helper_body = safety_src.split("def finalize_safe_workbook_bytes", 1)[1]
    assert "force_text_workbook(wb)" in helper_body
    assert "wb.save(" in helper_body
    assert helper_body.index("force_text_workbook(wb)") < helper_body.index("wb.save(")

    shared_builder_sources = [
        backend / "app/api/endpoints/agents/ai_agents/export.py",
        backend / "app/api/endpoints/agents/ai_agents/group_discussion_admin.py",
    ]
    for source in shared_builder_sources:
        text = source.read_text(encoding="utf-8")
        assert "wb.save(" not in text, source
        assert "finalize_safe_workbook_bytes(wb)" in text, source


def test_sanitize_excel_text_and_deflated_zip():
    cleaned = sanitize_excel_text("ab\x00cd\x0bef\x1f\r\n\t1")
    assert cleaned == "abcdef\r\n\t1"

    oversized = sanitize_excel_text("x" * (EXCEL_MAX_CELL_LENGTH + 500))
    assert len(oversized) <= EXCEL_MAX_CELL_LENGTH
    assert oversized.endswith("…（已截断）")

    wb = Workbook()
    ws = wb.active
    ws.append([
        sanitize_excel_text("首行\x00含非法控制符\r\n第二行"),
        "y" * (EXCEL_MAX_CELL_LENGTH + 200),
    ])
    raw_cell = ws.cell(row=1, column=3)
    raw_cell._value = "尾随\x00控制符"
    raw_cell.data_type = "s"
    force_text_workbook(wb)
    buf = BytesIO()
    wb.save(buf)

    with ZipFile(BytesIO(buf.getvalue())) as zf:
        sheet_info = zf.getinfo("xl/worksheets/sheet1.xml")
        assert sheet_info.compress_type == ZIP_DEFLATED
        assert b"&#13;" in zf.read("xl/worksheets/sheet1.xml")

    loaded = load_workbook(BytesIO(buf.getvalue()), data_only=False)
    assert loaded.active["A1"].value == "首行含非法控制符\r\n第二行"
    assert len(loaded.active["B1"].value) <= EXCEL_MAX_CELL_LENGTH
    assert loaded.active["C1"].value == "尾随控制符"


def test_export_selected_conversations_preserves_unanswered_questions_and_flags():
    req = ConversationExportRequest(session_ids=["s1"], include_archived=False)
    assert req.include_archived is False

    captured = {}

    class _MappingResult:
        def __init__(self, rows):
            self._rows = rows

        def mappings(self):
            return self

        def all(self):
            return self._rows

    class _FakeDb:
        def __init__(self, rows):
            self._rows = rows

        async def execute(self, stmt, params=None):
            captured["sql"] = str(stmt)
            captured["params"] = dict(params or {})
            return _MappingResult(self._rows)

    t0 = datetime(2026, 12, 8, 1, 0, tzinfo=timezone.utc)
    fake_rows = [
        {
            "id": 1, "session_id": "s1", "user_id": 10, "display_user_name": "张三",
            "student_id": "202601", "class_name": "高一1班", "study_year": "2026",
            "agent_id": 2, "display_agent_name": "助教", "message_type": "question",
            "content": "第一个未答问题", "response_time_ms": None, "created_at": t0,
        },
        {
            "id": 2, "session_id": "s1", "user_id": 10, "display_user_name": "张三",
            "student_id": "202601", "class_name": "高一1班", "study_year": "2026",
            "agent_id": 2, "display_agent_name": "助教", "message_type": "question",
            "content": "第二个问题", "response_time_ms": None, "created_at": t0,
        },
        {
            "id": 3, "session_id": "s1", "user_id": 10, "display_user_name": "张三",
            "student_id": "202601", "class_name": "高一1班", "study_year": "2026",
            "agent_id": 2, "display_agent_name": "助教", "message_type": "answer",
            "content": "第二个回答\x00带控制符\x07\r\n" + ("z" * 33000),
            "response_time_ms": 100, "created_at": t0,
        },
    ]

    resp = asyncio.run(
        export_api.export_selected_conversations_excel(
            req, current_user={"id": 1, "role_code": "admin"}, db=_FakeDb(fake_rows)
        )
    )

    assert "AND v.is_archived = FALSE" in captured["sql"]
    assert captured["params"]["row_limit"] == export_api.MAX_EXPORT_MESSAGE_ROWS + 1

    wb = load_workbook(BytesIO(resp.body), data_only=False)
    ws = wb.active
    qa_pairs = [(ws.cell(r, 9).value, ws.cell(r, 10).value) for r in range(2, ws.max_row + 1)]
    assert qa_pairs[0][0] == "第一个未答问题"
    assert not (qa_pairs[0][1] or "")
    assert qa_pairs[1][0] == "第二个问题"
    assert qa_pairs[1][1].startswith("第二个回答带控制符\r\n")
    assert len(qa_pairs[1][1]) <= EXCEL_MAX_CELL_LENGTH

    # 超过上限时主动返回 400
    too_many = [dict(fake_rows[0], id=i) for i in range(export_api.MAX_EXPORT_MESSAGE_ROWS + 1)]
    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            export_api.export_selected_conversations_excel(
                ConversationExportRequest(session_ids=["s1"]),
                current_user={"id": 1, "role_code": "admin"},
                db=_FakeDb(too_many),
            )
        )
    assert exc.value.status_code == 400
