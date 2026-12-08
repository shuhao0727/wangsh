"""Comprehensive isolated tests for XBK redesign & A1/A2/R3-v2 fixes."""

from __future__ import annotations

import asyncio
import importlib.util
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from fastapi import FastAPI, HTTPException
from openpyxl import load_workbook
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.api.endpoints.xbk import public_lookup, selections, students
from app.core.deps import get_current_user
from app.db.database import get_db
from app.models import XbkCourse, XbkSelection, XbkStudent
from pydantic import ValidationError
from app.schemas.xbk import (
    XbkBatchSelectionRequest,
    XbkBatchTransferRequest,
    XbkByStudentSelectionUpsert,
    XbkCourseUpsert,
    XbkPeriodCloneRequest,
    XbkSelectionUpsert,
    XbkStudentUpsert,
)
from app.services.xbk import analysis_service
from app.services.xbk.capacity_matrix_service import get_capacity_matrix
from app.services.xbk.course_selection_workbook import (
    CATALOG_SHEET,
    METADATA_SHEET,
    WorkbookCourse,
    WorkbookExpectation,
    WorkbookStudent,
    WorkbookValidationError,
    compute_baseline_id,
    parse_course_selection_workbook,
)
from app.services.xbk.export_service import build_export_frames
from app.services.xbk.exports.course_selection import build_student_course_selection_xlsx
from app.services.xbk.operations_service import (
    execute_batch_selections,
    upsert_selection_by_student,
)
from app.services.xbk.period_clone_service import clone_period
from app.services.xbk.public_config import XbkPublicConfigService
from app.services.xbk.transfer_service import execute_batch_transfer
from app.utils.rate_limit import rate_limiter

YEAR = "2026-2027"
TERM = "上学期"


class MemoryDb:
    def __init__(self, session: Session):
        self.session = session

    async def execute(self, stmt):
        return self.session.execute(stmt)

    def add(self, row):
        self.session.add(row)

    async def flush(self):
        self.session.flush()

    async def commit(self):
        self.session.commit()

    async def rollback(self):
        self.session.rollback()

    async def refresh(self, row):
        self.session.refresh(row)


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:")
    for model in (XbkStudent, XbkCourse, XbkSelection):
        model.__table__.create(engine)
    with Session(engine, expire_on_commit=False) as session:
        yield MemoryDb(session)
    engine.dispose()


def mk_student(no="S1", *, year=YEAR, term=TERM, grade="高一", cls="1班", status="active", name=None):
    return XbkStudent(
        year=year, term=term, grade=grade, class_name=cls,
        student_no=no, name=name or no, status=status, is_deleted=False,
    )


def mk_course(code="C1", *, year=YEAR, term=TERM, grade="高一", quota=2, teacher="张老师"):
    return XbkCourse(
        year=year, term=term, grade=grade, course_code=code,
        course_name=f"课程{code}", quota=quota, teacher=teacher,
        location="A101", is_deleted=False,
    )


def mk_selection(no="S1", code="C1", *, year=YEAR, term=TERM, grade="高一", deleted=False):
    return XbkSelection(
        year=year, term=term, grade=grade, student_no=no,
        name=no, course_code=code, is_deleted=deleted,
    )


def seed(db: MemoryDb, *rows):
    db.session.add_all(rows)
    db.session.commit()


def test_migration_20261208_0001_metadata():
    mig_path = (
        Path(__file__).resolve().parents[2]
        / "alembic" / "versions" / "20261208_0001_xbk_status_and_selection_unique.py"
    )
    spec = importlib.util.spec_from_file_location("xbk_mig_test", mig_path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.revision == "20261208_0001"
    assert mod.down_revision == "20261206_0001"


def test_reselect_dropped_course_avoids_ghost_conflict(db: MemoryDb):
    seed(
        db,
        mk_student("S1"),
        mk_course("C1"),
        mk_course("C2"),
        mk_selection("S1", "C1", deleted=True),
        mk_selection("S1", "C2", deleted=False),
    )
    res = asyncio.run(
        upsert_selection_by_student(
            db,
            XbkByStudentSelectionUpsert(year=2026, term=TERM, student_no="S1", course_code="C1"),
        )
    )
    assert res["course_code"] == "C1"
    active = db.session.scalars(
        select(XbkSelection).where(XbkSelection.is_deleted.is_(False))
    ).all()
    assert len(active) == 1 and active[0].course_code == "C1"


def test_student_status_decoupling_cascades_and_name_sync(db: MemoryDb):
    s1 = mk_student("S1", status="active", name="原名")
    s2 = mk_student("S2", status="suspended")
    s3 = mk_student("S3", status="exempt")
    seed(db, s1, s2, s3, mk_course("C1"), mk_selection("S1", "C1"))

    summary = asyncio.run(analysis_service.get_summary(db, year=YEAR, term=TERM))
    assert (summary["students"], summary["active_students"]) == (3, 1)
    assert (summary["suspended_count"], summary["exempt_count"], summary["unselected_count"]) == (2, 1, 0)

    # Rename active student -> syncs active selection name
    asyncio.run(
        students.update_student(
            s1.id,
            XbkStudentUpsert(year=2026, term=TERM, grade="高一", class_name="1班", student_no="S1", name="新名", status="active"),
            db, {},
        )
    )
    sel_name = db.session.scalar(
        select(XbkSelection.name).where(XbkSelection.student_no == "S1", XbkSelection.is_deleted.is_(False))
    )
    assert sel_name == "新名"

    # Switch to suspended -> cascades soft-delete of active selection
    asyncio.run(
        students.update_student(
            s1.id,
            XbkStudentUpsert(year=2026, term=TERM, grade="高一", class_name="1班", student_no="S1", name="新名", status="suspended"),
            db, {},
        )
    )
    assert db.session.scalar(
        select(XbkSelection).where(XbkSelection.student_no == "S1", XbkSelection.is_deleted.is_(False))
    ) is None

    # Assigning a course to suspended/exempt student raises 409
    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            upsert_selection_by_student(
                db,
                XbkByStudentSelectionUpsert(year=2026, term=TERM, student_no="S2", course_code="C1"),
            )
        )
    assert exc.value.status_code == 409


def test_exact_class_filter_export_and_unset_grade_course_visibility(db: MemoryDb):
    seed(
        db,
        mk_student("S1", grade="高一", cls="1班"),
        mk_student("S11", grade="高一", cls="11班"),
        mk_course("C_ALL", grade=None),
        mk_course("C_G1", grade="高一"),
        mk_course("C_G2", grade="高二"),
        mk_selection("S1", "C_G1"),
        mk_selection("S11", "C_ALL"),
    )
    wb = load_workbook(
        asyncio.run(build_student_course_selection_xlsx(db, YEAR, TERM, "1班", None, None, grade="高一"))
    )
    visible = [s.title for s in wb.worksheets if s.sheet_state == "visible"]
    assert visible == [CATALOG_SHEET, "高一1班"]

    df, _diag = asyncio.run(
        build_export_frames(
            db, scope="students", year=YEAR, term=TERM, grade="高一", class_name="1班", search_text=None,
        )
    )
    assert list(df["学号"]) == ["S1"]

    stats = asyncio.run(analysis_service.get_course_stats(db, year=YEAR, term=TERM, grade="高一"))
    codes = {
        item["course_code"]
        for item in stats["items"]
        if item["course_code"] not in {"未选", "休学", "免修"}
    }
    assert codes == {"C_ALL", "C_G1"}


def _build_lookup_app(db: MemoryDb, config_ref: dict, user_ref: dict) -> FastAPI:
    app = FastAPI()
    app.include_router(public_lookup.router, prefix="/api/v1/xbk/public")

    async def fake_db():
        yield db

    async def fake_user():
        return user_ref["user"]

    app.dependency_overrides[get_db] = fake_db
    app.dependency_overrides[get_current_user] = fake_user
    return app


def test_public_lookup_and_my_selection_security(db: MemoryDb, monkeypatch):
    seed(
        db,
        mk_student("S001", name="张三"),
        mk_student("S002", name="李四", status="suspended"),
        mk_course("C1"),
        mk_selection("S001", "C1"),
    )
    rate_limiter._mem._windows.clear()
    config_ref = {"enabled": True, "public_mode": "self_lookup"}
    user_ref = {"user": {"role_code": "student", "student_id": "S001", "username": "stu"}}

    async def fake_cfg(_db):
        return dict(config_ref)

    monkeypatch.setattr(XbkPublicConfigService, "get_config", staticmethod(fake_cfg))
    app = _build_lookup_app(db, config_ref, user_ref)

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test.invalid"
        ) as client:
            r_ok = await client.post("/api/v1/xbk/public/lookup", json={"year": 2026, "term": TERM, "student_no": "S001", "name": "张三"})
            assert r_ok.status_code == 200 and r_ok.json()["course_code"] == "C1"

            r_susp = await client.post("/api/v1/xbk/public/lookup", json={"year": 2026, "term": TERM, "student_no": "S002", "name": "李四"})
            assert r_susp.status_code == 200 and r_susp.json()["selection_status"] == "休学"

            r_bad = await client.post("/api/v1/xbk/public/lookup", json={"year": 2026, "term": TERM, "student_no": "S001", "name": "王五"})
            assert r_bad.status_code == 404

            r_me = await client.get("/api/v1/xbk/public/my-selection", params={"year": 2026, "term": TERM})
            assert r_me.status_code == 200, r_me.text
            assert r_me.json()["student_no"] == "S001"

            config_ref["enabled"] = False
            r_closed = await client.post("/api/v1/xbk/public/lookup", json={"year": 2026, "term": TERM, "student_no": "S001", "name": "张三"})
            assert r_closed.status_code == 403

            config_ref["enabled"] = True
            for _ in range(8):
                await client.post("/api/v1/xbk/public/lookup", json={"year": 2026, "term": TERM, "student_no": "S001", "name": "王五"})
            r_limit = await client.post("/api/v1/xbk/public/lookup", json={"year": 2026, "term": TERM, "student_no": "S001", "name": "张三"})
            assert r_limit.status_code == 429

    asyncio.run(scenario())


def test_r3_v2_scoped_roundtrip_and_grade_validation(db: MemoryDb):
    seed(
        db,
        mk_student("S1", grade="高一", cls="1班"),
        mk_student("S2", grade="高一", cls="2班"),
        mk_student("S3", grade="高二", cls="1班"),
        mk_course("C1", grade="高一"),
        mk_course("C2", grade="高一"),
        mk_course("CG2", grade="高二"),
        mk_selection("S1", "C1"),
        mk_selection("S2", "C1"),
        mk_selection("S3", "CG2", grade="高二"),
    )
    raw = asyncio.run(
        build_student_course_selection_xlsx(db, YEAR, TERM, "1班", None, None, grade="高一")
    ).getvalue()
    wb = load_workbook(BytesIO(raw))
    assert [wb[METADATA_SHEET].cell(6, c).value for c in (1, 2, 3)] == ["筛选范围", "高一", "1班"]

    # Change S1 choice input column D2 from C1 -> C2
    wb["高一1班"]["D2"].value = "C2"
    edited = BytesIO()
    wb.save(edited)
    students_exp = (WorkbookStudent("高一1班", "高一", "1班", "S1", "S1", "C1"),)
    courses_exp = (
        WorkbookCourse("C1", "课程C1", 2, "高一"),
        WorkbookCourse("C2", "课程C2", 2, "高一"),
    )
    expectation = WorkbookExpectation(
        year=YEAR, term=TERM,
        baseline_id=compute_baseline_id(YEAR, TERM, students_exp, courses_exp, scope_grade="高一", scope_class="1班"),
        students=students_exp, courses=courses_exp, scope_grade="高一", scope_class="1班",
    )
    parsed = parse_course_selection_workbook(edited.getvalue(), expected=expectation)
    changed = [r for r in parsed.rows if r.action != "no_change"]
    assert len(changed) == 1 and changed[0].submitted_course == "C2"

    # Cross-grade selection rejected
    wb2 = load_workbook(BytesIO(raw))
    wb2["高一1班"]["D2"].value = "CG2"
    bad_buf = BytesIO()
    wb2.save(bad_buf)
    with pytest.raises(WorkbookValidationError):
        parse_course_selection_workbook(bad_buf.getvalue(), expected=expectation)


def test_batch_selection_swap_and_auto_assign(db: MemoryDb):
    seed(
        db,
        mk_student("S1"), mk_student("S2"), mk_student("S3"),
        mk_course("C1", quota=1), mk_course("C2", quota=1), mk_course("C3", quota=2),
        mk_selection("S1", "C1"), mk_selection("S2", "C2"),
    )
    # Atomic swap even when C1 & C2 both have quota=1 and are full!
    swap_res = asyncio.run(
        execute_batch_selections(
            db,
            XbkBatchSelectionRequest(year=2026, term=TERM, action="swap", student_nos=["S1", "S2"]),
        )
    )
    assert swap_res.affected == 2
    s1_code = db.session.scalar(select(XbkSelection.course_code).where(XbkSelection.student_no == "S1", XbkSelection.is_deleted.is_(False)))
    s2_code = db.session.scalar(select(XbkSelection.course_code).where(XbkSelection.student_no == "S2", XbkSelection.is_deleted.is_(False)))
    assert (s1_code, s2_code) == ("C2", "C1")

    # Auto assign dry_run vs apply
    dry = asyncio.run(
        execute_batch_selections(
            db,
            XbkBatchSelectionRequest(year=2026, term=TERM, action="auto_assign", dry_run=True),
        )
    )
    assert dry.dry_run is True and dry.affected == 1
    assert db.session.scalar(select(XbkSelection).where(XbkSelection.student_no == "S3", XbkSelection.is_deleted.is_(False))) is None

    applied = asyncio.run(
        execute_batch_selections(
            db,
            XbkBatchSelectionRequest(year=2026, term=TERM, action="auto_assign", dry_run=False),
        )
    )
    assert applied.affected == 1 and applied.items[0].to_course == "C3"


def test_batch_transfer_clone_and_capacity_matrix(db: MemoryDb):
    seed(
        db,
        mk_student("S1", cls="1班"), mk_student("S2", cls="2班"), mk_student("SG3", grade="高三", cls="1班"),
        mk_course("C1", quota=1), mk_course("CN", grade=None, quota=2),
        mk_selection("S1", "C1"), mk_selection("S2", "C1"),
    )
    with pytest.raises(HTTPException) as exc:
        asyncio.run(
            execute_batch_transfer(
                db,
                XbkBatchTransferRequest(year=2026, term=TERM, student_nos=["S1"], target_class_name="2班", on_capacity_conflict="reject"),
            )
        )
    assert exc.value.status_code == 409

    res = asyncio.run(
        execute_batch_transfer(
            db,
            XbkBatchTransferRequest(year=2026, term=TERM, student_nos=["S1"], target_class_name="2班", on_capacity_conflict="unselect"),
        )
    )
    assert res.moved == 1 and res.unselected == 1
    assert db.session.get(XbkStudent, 1).class_name == "2班"

    # Period clone promote_grade
    clone_dry = asyncio.run(
        clone_period(
            db,
            XbkPeriodCloneRequest(source_year=2026, source_term=TERM, target_year=2027, target_term=TERM, promote_grade=True, dry_run=True),
        )
    )
    assert clone_dry.students_copied == 2 and clone_dry.graduated_skipped == 1 and clone_dry.courses_copied == 2
    assert db.session.scalars(select(XbkStudent).where(XbkStudent.year == "2027-2028")).all() == []

    clone_real = asyncio.run(
        clone_period(
            db,
            XbkPeriodCloneRequest(source_year=2026, source_term=TERM, target_year=2027, target_term=TERM, promote_grade=True, dry_run=False),
        )
    )
    assert clone_real.students_copied == 2
    promoted = db.session.scalar(select(XbkStudent.grade).where(XbkStudent.year == "2027-2028", XbkStudent.student_no == "S1"))
    assert promoted == "高二"

    matrix = asyncio.run(get_capacity_matrix(db, year=YEAR, term=TERM, grade="高一"))
    assert len(matrix["classes"]) == 1 and len(matrix["courses"]) == 2
    c1_cell = next(c for c in matrix["cells"] if c["course_code"] == "C1")
    assert c1_cell["used"] == 1 and c1_cell["remaining"] == 0 and c1_cell["status"] == "full"


def test_hardening_guards_batch_clone_stats_and_exports(db: MemoryDb):
    """覆盖写保护、幂等批量、跨年级超额/跨期聚合、班号升年级与导出筛选精度。"""
    for reserved in ("未选", "休学", "免修"):
        with pytest.raises(ValidationError):
            XbkCourseUpsert(year=2026, term=TERM, course_code=reserved, course_name="无效")

    s1 = mk_student("S1", grade="高一", cls="高一(1)班")
    s2 = mk_student("S2", grade="高一", cls="高一(1)班")
    s_susp = mk_student("S3", grade="高一", cls="高一(1)班", status="suspended")
    c2 = mk_course("2", grade="高一", quota=3)
    c10 = mk_course("10", grade="高一", quota=1)
    c_prev = mk_course("10", year="2025-2026", grade="高一", quota=2)
    s_prev = mk_student("SP1", year="2025-2026", grade="高一", cls="高一(1)班")
    sel_prev = mk_selection("SP1", "10", year="2025-2026", grade="高一")
    sel1 = mk_selection("S1", "10", grade="高一")
    sel1.name = None  # legacy blank snapshot name falls back to student name in export
    seed(db, s1, s2, s_susp, c2, c10, c_prev, s_prev, sel_prev, sel1)

    with pytest.raises(HTTPException) as hijack:
        asyncio.run(selections.update_selection(
            sel1.id, XbkSelectionUpsert(year=2026, term=TERM, student_no="S2", course_code="2"), db, {},
        ))
    assert hijack.value.status_code == 409

    with pytest.raises(HTTPException) as clear_susp:
        asyncio.run(upsert_selection_by_student(
            db, XbkByStudentSelectionUpsert(year=2026, term=TERM, student_no="S3", course_code="未选"),
        ))
    assert clear_susp.value.status_code == 409

    with pytest.raises(HTTPException) as bad_re:
        asyncio.run(execute_batch_selections(db, XbkBatchSelectionRequest(
            year=2026, term=TERM, action="reassign_course", source_course_code="未选", target_course_code="2",
        )))
    assert bad_re.value.status_code == 422

    # Idempotent batch assign on full quota=1 course does not falsely 409; skips unchanged S1
    dry_noop = asyncio.run(execute_batch_selections(db, XbkBatchSelectionRequest(
        year=2026, term=TERM, action="assign", student_nos=["S1"], target_course_code="10", dry_run=True,
    )))
    assert (dry_noop.affected, dry_noop.skipped) == (0, 1)
    dry_assign = asyncio.run(execute_batch_selections(db, XbkBatchSelectionRequest(
        year=2026, term=TERM, action="assign", student_nos=["S1", "S2"], target_course_code="2", dry_run=True,
    )))
    assert (dry_assign.affected, dry_assign.skipped) == (2, 0)

    # Multi-period get_course_stats does not double-count across 2025-2026 and 2026-2027
    all_stats = asyncio.run(analysis_service.get_course_stats(db))
    c10_rows = [r for r in all_stats["items"] if r["course_code"] == "10"]
    assert sorted(r["count"] for r in c10_rows) == [1, 1]

    # Cross-grade bucket overbooked parity: 高二 student in 高一-only course counts as overbooked=1
    seed(db, mk_student("SG2", grade="高二", cls="1班"), mk_selection("SG2", "2", grade="高一"))
    summary = asyncio.run(analysis_service.get_summary(db, year=YEAR, term=TERM))
    c_stats = asyncio.run(analysis_service.get_course_stats(db, year=YEAR, term=TERM))["items"]
    c2_stat = next(r for r in c_stats if r["course_code"] == "2")
    assert summary["overbooked_bucket_count"] == 1 and c2_stat["overbooked_class_count"] == 1
    cls_stats = asyncio.run(analysis_service.get_class_stats(db, year=YEAR, term=TERM))["items"]
    g1_cls = next(r for r in cls_stats if r["class_name"] == "高一(1)班")
    assert (g1_cls["suspended_only_count"], g1_cls["exempt_count"]) == (1, 0)

    # Clone prefix promotion + overwrite to suspended soft-deletes target selection
    seed(db, mk_student("S1", year="2027-2028", grade="高二", cls="高二(1)班"), mk_selection("S1", "2", year="2027-2028", grade="高二"))
    s1.status = "suspended"
    db.session.commit()
    res_clone = asyncio.run(clone_period(db, XbkPeriodCloneRequest(
        source_year=2026, source_term=TERM, target_year=2027, target_term=TERM,
        promote_grade=True, conflict_policy="overwrite", dry_run=False,
    )))
    assert res_clone.students_copied >= 1
    cloned_s2 = db.session.scalar(select(XbkStudent).where(XbkStudent.year == "2027-2028", XbkStudent.student_no == "S2"))
    assert cloned_s2.class_name == "高二(1)班"
    assert db.session.scalar(select(XbkSelection).where(XbkSelection.year == "2027-2028", XbkSelection.student_no == "S1", XbkSelection.is_deleted.is_(False))) is None

    # Export course numeric sort, filter parity & name fallback
    df_c, _ = asyncio.run(build_export_frames(db, scope="courses", year=YEAR, term=TERM, grade=None, class_name=None, search_text=None))
    assert list(df_c["课程代码"]) == ["2", "10"]
    df_s, _ = asyncio.run(build_export_frames(db, scope="students", year=YEAR, term=TERM, grade=None, class_name=None, search_text=None, status="suspended"))
    assert set(df_s["学号"]) == {"S1", "S3"}
    df_sel, _ = asyncio.run(build_export_frames(db, scope="selections", year=YEAR, term=TERM, grade=None, class_name=None, search_text=None, course_code="2", selection_status="selected"))
    assert list(df_sel["学号"]) == ["SG2"]


def test_combined_xbk_router_prefers_by_student_over_selection_id(db: MemoryDb):
    """P0 回归：PUT /data/selections/by-student 不得被 PUT /data/selections/{selection_id} 遮蔽。"""
    from app.api.endpoints.xbk import router as xbk_router

    seed(db, mk_student("S10", grade="高一", cls="1班"), mk_course("C1", grade="高一", quota=3))

    app = FastAPI()
    app.include_router(xbk_router, prefix="/api/v1/xbk")
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: {"role_code": "admin", "id": 1}

    async def scenario():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test.invalid"
        ) as client:
            res = await client.put(
                "/api/v1/xbk/data/selections/by-student",
                json={"year": YEAR, "term": TERM, "student_no": "S10", "course_code": "C1"},
            )
            assert res.status_code == 200, res.text
            assert res.json()["student_no"] == "S10"
            assert res.json()["course_code"] == "C1"

    asyncio.run(scenario())


def test_r3_export_round_trip_preserves_leading_zero_whitespace_and_prefixed_class(db: MemoryDb):
    """P0/P1 往返闭环：含前导零课程、旧空选、姓名空白与带年级前缀班级均可导出并无损回导。"""
    from app.api.endpoints.xbk.course_selection_workbook import (
        load_current_workbook_expectation,
    )
    from app.services.xbk.course_selection_workbook_apply import (
        apply_course_selection_workbook_plan,
        preview_course_selection_workbook,
    )

    seed(
        db,
        mk_student("0001", grade="高一", cls="高一1班", name=" 林清岚 "),
        mk_student("0002", grade="高一", cls="高一1班", name="陈思远"),
        mk_student("0003", grade="高二", cls="高二1班", name="陆远航"),
        mk_course("01", grade="高一", quota=3),
        mk_course("09", grade="高一", quota=3),
        mk_course("201", grade="高二", quota=3),
        mk_selection("0001", "", grade="高一"),
        mk_selection("0002", "01", grade="高一"),
    )

    output = asyncio.run(
        build_student_course_selection_xlsx(db, YEAR, TERM, None, None, None)
    )
    wb = load_workbook(output)
    assert "高一1班" in wb.sheetnames
    assert "高一高一1班" not in wb.sheetnames
    assert "高二1班" in wb.sheetnames

    g1_sheet = wb["高一1班"]
    assert g1_sheet["D2"].number_format == "@"
    assert g1_sheet["D3"].number_format == "@"
    assert g1_sheet.column_dimensions["D"].number_format == "@"
    dv_formula = g1_sheet.data_validations.dataValidation[0].formula1
    assert dv_formula.startswith('=IF(OR(D2="",D2="未选"),TRUE,IFERROR(')
    assert "$F$3:$H$" in dv_formula

    # 未修改原样回导：即使存在 "" 空选和姓名空白，也必须通过 SHA-256 基线校验且变更数为 0
    expectation = asyncio.run(load_current_workbook_expectation(db, YEAR, TERM))
    preview_noop = preview_course_selection_workbook(output.getvalue(), expectation=expectation)
    assert preview_noop.changed_rows == ()

    # 仅修改两位学生：前导零 "09" 与退选 "未选"，随后预览并确认应用
    for row_idx in range(2, g1_sheet.max_row + 1):
        sno = str(g1_sheet.cell(row=row_idx, column=2).value)
        if sno == "0001":
            g1_sheet.cell(row=row_idx, column=4, value="09")
        elif sno == "0002":
            g1_sheet.cell(row=row_idx, column=4, value="未选")
    edited = BytesIO()
    wb.save(edited)
    edited.seek(0)

    plan = preview_course_selection_workbook(edited.getvalue(), expectation=expectation)
    assert [(r.student_no, r.action, r.target_course) for r in plan.changed_rows] == [
        ("0001", "select", "09"),
        ("0002", "set_unselected", None),
    ]
    assert plan.changed_rows[1].submitted_course == "未选"
    res = asyncio.run(
        apply_course_selection_workbook_plan(
            db,
            plan,
            expected_plan_id=plan.plan_id,
            source_expectation=expectation,
        )
    )
    asyncio.run(db.commit())
    assert res.status == "applied"
    assert res.changed == 2


def test_unique_sheet_name_case_insensitive_and_special_names():
    from app.services.xbk.exports.common import safe_sheet_name, unique_sheet_name

    assert safe_sheet_name("'test'") == "test"
    assert safe_sheet_name("///") == "Sheet"
    assert safe_sheet_name("History") == "History_表"
    used: set[str] = set()
    assert unique_sheet_name("a01", used) == "a01"
    assert unique_sheet_name("A01", used) == "A01_2"


def test_single_import_preserves_omitted_columns_rejects_student_grade_mismatch_and_reports_applied_period(db: MemoryDb):
    import io
    import pandas as pd
    from starlette.datastructures import UploadFile
    from app.api.endpoints.xbk.import_export import import_data, preview_import

    seed(
        db,
        mk_student("S01", grade="高一", cls="1班", name="甲"),
        mk_student("S02", grade="高一", cls="1班", name="乙", status="suspended"),
        mk_course("C01", grade="高一", quota=3, teacher="原老师"),
        mk_course("C02", grade="高一", quota=3, teacher="李老师"),
    )
    # 补写 S01 gender 与 C01 location
    s1 = db.session.execute(select(XbkStudent).where(XbkStudent.student_no == "S01")).scalar_one()
    s1.gender = "女"
    c1 = db.session.execute(select(XbkCourse).where(XbkCourse.course_code == "C01")).scalar_one()
    c1.location = "原机房"
    asyncio.run(db.commit())

    def xlsx_upload(rows, name="up.xlsx"):
        buf = io.BytesIO()
        pd.DataFrame(rows).to_excel(buf, index=False, engine="openpyxl")
        buf.seek(0)
        return UploadFile(filename=name, file=buf)

    # 1) 缺 年级/性别 导入更新学生：不得把 grade / gender 清空为 NULL
    res_s = asyncio.run(
        import_data(
            scope="students", year=YEAR, term=TERM, grade=None, skip_invalid=True,
            file=xlsx_upload([{"班级": "2班", "学号": "S01", "姓名": "甲"}]),
            db=db, _={},
        )
    )
    assert res_s["updated"] == 1
    assert res_s["applied_year"] == YEAR and res_s["applied_term"] == TERM
    db.session.expire_all()
    s1_after = db.session.execute(select(XbkStudent).where(XbkStudent.student_no == "S01")).scalar_one()
    assert s1_after.class_name == "2班"
    assert s1_after.grade == "高一"
    assert s1_after.gender == "女"

    # 2) students 导入同样拦截页面选定年级与文件年级的冲突
    with pytest.raises(HTTPException) as grade_exc:
        asyncio.run(
            preview_import(
                scope="students", year=YEAR, term=TERM, grade="高一",
                file=xlsx_upload([{"年级": "高二", "班级": "1班", "学号": "S03", "姓名": "丙"}]),
                db=db, _={},
            )
        )
    assert grade_exc.value.status_code == 422
    assert "高二" in str(grade_exc.value.detail) and "高一" in str(grade_exc.value.detail)

    # 3) 缺 课程负责人/上课地点 导入更新课程：不得清空 teacher / location
    res_c = asyncio.run(
        import_data(
            scope="courses", year=YEAR, term=TERM, grade=None, skip_invalid=True,
            file=xlsx_upload([{"课程代码": "C01", "课程名称": "新课名", "各班限报人数": 5}]),
            db=db, _={},
        )
    )
    assert res_c["updated"] == 1
    db.session.expire_all()
    c1_after = db.session.execute(select(XbkCourse).where(XbkCourse.course_code == "C01")).scalar_one()
    assert c1_after.course_name == "新课名" and c1_after.quota == 5
    assert c1_after.teacher == "原老师" and c1_after.location == "原机房"

    # 4) selections 同批同生两门不同课：预览即带行号报 409
    with pytest.raises(HTTPException) as dup_exc:
        asyncio.run(
            preview_import(
                scope="selections", year=YEAR, term=TERM, grade=None,
                file=xlsx_upload([
                    {"学号": "S01", "课程代码": "C01"},
                    {"学号": "S01", "课程代码": "C02"},
                ]),
                db=db, _={},
            )
        )
    assert dup_exc.value.status_code == 409
    assert "第3行与第2行" in str(dup_exc.value.detail) and "S01" in str(dup_exc.value.detail)

    # 5) 休学学生选课记录（哪怕课程代码写了 "休学"）：优先报学生休学状态而非“课程不存在”
    susp_preview = asyncio.run(
        preview_import(
            scope="selections", year=YEAR, term=TERM, grade=None,
            file=xlsx_upload([{"学号": "S02", "课程代码": "休学"}]),
            db=db, _={},
        )
    )
    assert susp_preview["invalid_rows"] == 1
    msg = susp_preview["errors"][0]["errors"][0]
    assert "休学" in msg and "课程不存在" not in msg


def test_exports_empty_courses_headers_distribution_titles_template_and_content_disposition(db: MemoryDb):
    from urllib.parse import unquote
    from app.api.endpoints.xbk.exports import export_tables
    from app.api.endpoints.xbk.import_templates import build_template_response
    from app.services.xbk.exports.class_distribution import build_class_distribution_xlsx
    from app.services.xbk.exports.teacher_distribution import build_teacher_distribution_xlsx

    # 1) 空课程导出仍带完整 8 列表头
    df_empty, _ = asyncio.run(
        build_export_frames(db, scope="courses", year=YEAR, term=TERM, grade=None, class_name=None, search_text=None)
    )
    assert list(df_empty.columns) == ["学年", "学期", "年级", "课程代码", "课程名称", "课程负责人", "各班限报人数", "上课地点"]

    # 2) 模板响应包含列级 @ 文本格式且中文列宽足够（>=12）
    tpl_res = build_template_response("students")
    tpl_bytes = asyncio.run(_drain_streaming_response(tpl_res))
    tpl_wb = load_workbook(BytesIO(tpl_bytes))
    tpl_ws = tpl_wb["template"]
    assert tpl_ws.column_dimensions["E"].number_format == "@"
    assert tpl_ws.column_dimensions["D"].number_format == "@"
    assert float(tpl_ws.column_dimensions["E"].width or 0) >= 12

    # 3) 分发表保留特殊班级名称（文科1班/2026级1班），教师签到表按 高一 -> 高二 -> 高三 排序且冻结 A6
    seed(
        db,
        mk_student("D3", grade="高三", cls="文科1班", name="高三甲"),
        mk_student("D2", grade="高二", cls="2026级1班", name="高二乙"),
        mk_student("D1", grade="高一", cls="高一1班", name="高一丙"),
        mk_course("C10", grade=None, quota=5),
        mk_selection("D3", "C10", grade="高三"),
        mk_selection("D2", "C10", grade="高二"),
        mk_selection("D1", "C10", grade="高一"),
    )
    dist_wb = load_workbook(asyncio.run(build_class_distribution_xlsx(db, YEAR, TERM, None, None, None, None)))
    assert "高三文科1班" in dist_wb.sheetnames
    assert "文科1班" in str(dist_wb["高三文科1班"]["A1"].value)
    assert "2026级1班" in str(dist_wb["高二2026级1班"]["A1"].value)
    assert "高一高一" not in "".join(dist_wb.sheetnames)

    teacher_wb = load_workbook(asyncio.run(build_teacher_distribution_xlsx(db, YEAR, TERM, None, None, None)))
    c10_ws = teacher_wb["C10"]
    assert c10_ws.freeze_panes == "A6"
    assert [c10_ws["B6"].value, c10_ws["B7"].value, c10_ws["B8"].value] == ["高一丙", "高二乙", "高三甲"]
    assert c10_ws["A6"].value == "高一1班"

    # 4) exports.py 下载文件名包含年级并安全编码 / 符号
    http_res = asyncio.run(
        export_tables("distribution", YEAR, f"{TERM}/春", "高一", "高一1班", None, None, db, {})
    )
    cd = http_res.headers["Content-Disposition"]
    assert "filename*=UTF-8''" in cd
    decoded_cd = unquote(cd.split("filename*=UTF-8''", 1)[1])
    assert "高一1班" in decoded_cd and "/" not in decoded_cd


async def _drain_streaming_response(response) -> bytes:
    chunks: list[bytes] = []
    async for chunk in response.body_iterator:
        chunks.append(chunk if isinstance(chunk, bytes) else chunk.encode("utf-8"))
    return b"".join(chunks)
