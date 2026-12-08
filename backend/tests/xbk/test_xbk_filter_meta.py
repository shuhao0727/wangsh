"""ASGI metadata contract against only the three synthetic, in-memory XBK tables."""
import httpx
import pytest
import pytest_asyncio
from fastapi import FastAPI
from sqlalchemy import event
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.api.endpoints.xbk import bulk_ops
from app.api.endpoints.xbk._common import get_xbk_roster_flag, require_xbk_access, require_xbk_catalog_access
from app.db.database import get_db
from app.models import XbkCourse, XbkSelection, XbkStudent


YEAR = "2030-2031"
YEARS = ["2032-2033", "2031-2032", YEAR, "2029-2030"]
YEAR_TERMS = ["A", "B", "C", "D"]
ALL_TERMS = [*YEAR_TERMS, "course-only", "selection-only", "student-only"]
ALL_CLASSES = ["1", "2", "3", "4", "5"]
PATH = "/xbk/data/meta"


@pytest_asyncio.fixture
async def meta_db():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    sessions = async_sessionmaker(engine)
    try:
        async with engine.begin() as conn:
            for model in (XbkStudent, XbkCourse, XbkSelection):
                await conn.run_sync(model.__table__.create)

        app = FastAPI()
        app.include_router(bulk_ops.router, prefix="/xbk/data")

        async def database():
            async with sessions() as db:
                yield db

        app.dependency_overrides[get_db] = database
        app.dependency_overrides[require_xbk_access] = lambda: None
        app.dependency_overrides[require_xbk_catalog_access] = lambda: None
        app.dependency_overrides[get_xbk_roster_flag] = lambda: True
        reads = []

        @event.listens_for(engine.sync_engine, "before_cursor_execute")
        def count_selects(conn, cursor, statement, params, context, many):
            if statement.lstrip().upper().startswith("SELECT"):
                reads.append(statement)

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            yield client, sessions, reads
    finally:
        await engine.dispose()


@pytest_asyncio.fixture
async def seeded(meta_db):
    client, sessions, reads = meta_db
    rows = []
    for year, term, grade, cls in [
        (YEAR, "A", "高一", "1"), (YEAR, "A", "高二", "2"),
        (YEAR, "B", "高三", "3"), (YEAR, "A", None, "4"),
        (YEAR, "", "", ""), ("2029-2030", "student-only", "高一", "5"),
        (YEAR, "A", "高一", "1"),  # duplicate option, distinct student
    ]:
        rows.append(XbkStudent(year=year, term=term, grade=grade, class_name=cls,
                               student_no=str(len(rows)), name="合成学生"))
    rows.extend([
        XbkCourse(year=YEAR, term="A", grade="高一", course_code="1", course_name="重复学期"),
        XbkCourse(year=YEAR, term="C", grade=None, course_code="2", course_name="全年级课程"),
        XbkCourse(year="2031-2032", term="course-only", grade="高二", course_code="3", course_name="目录独有"),
        XbkSelection(year=YEAR, term="D", grade="高三", student_no="orphan", course_code="1"),
        XbkSelection(year="2032-2033", term="selection-only", grade="高一", student_no="x", course_code="2"),
        XbkStudent(year=YEAR, term="A", grade="高一", class_name="已删班", student_no="x", name="x", is_deleted=True),
    ])
    for model, fields in [
        (XbkStudent, dict(class_name="已删名册", student_no="x", name="x")),
        (XbkCourse, dict(course_code="x", course_name="x")),
        (XbkSelection, dict(student_no="x", course_code="x")),
    ]:
        rows.append(model(year="2099-2100", term="deleted", grade="高一", is_deleted=True, **fields))
    async with sessions.begin() as db:
        db.add_all(rows)
    return client, reads


@pytest.mark.asyncio
@pytest.mark.parametrize("scope", [{}, {"scope": "filter"}])
async def test_empty_database(meta_db, scope):
    client, _, _ = meta_db
    response = await client.get(PATH, params=scope)
    assert response.status_code == 200
    assert response.json() == {"years": [], "terms": [], "classes": []}


@pytest.mark.asyncio
@pytest.mark.parametrize("filters, years, terms, classes", [
    ({}, YEARS, ALL_TERMS, ALL_CLASSES),
    ({"year": "2030"}, [YEAR], YEAR_TERMS, ["1", "2", "3", "4"]),
    ({"grade": "高一"}, ["2032-2033", YEAR, "2029-2030"], ["A", "selection-only", "student-only"], ["1", "5"]),
    ({"term": "C"}, [YEAR], ["C"], []),
    ({"year": YEAR, "term": "C", "grade": "高一"}, [], [], []),
    ({"year": YEAR, "term": "A", "grade": "高一"}, [YEAR], ["A"], ["1"]),
    ({"year": YEAR, "grade": "高三"}, [YEAR], ["B", "D"], ["3"]),
    ({"year": "2099-2100"}, [], [], []),
])
async def test_default_meta_matches_all_supplied_filters(seeded, filters, years, terms, classes):
    client, _ = seeded
    response = await client.get(PATH, params=filters)
    assert response.status_code == 200
    assert response.json() == {"years": years, "terms": terms, "classes": classes}


@pytest.mark.asyncio
@pytest.mark.parametrize("filters, terms, classes", [
    ({}, ALL_TERMS, ALL_CLASSES),
    ({"term": "", "grade": ""}, ALL_TERMS, ALL_CLASSES),
    ({"year": "2030"}, YEAR_TERMS, ["1", "2", "3", "4"]),
    ({"term": "A"}, ALL_TERMS, ["1", "2", "4"]),
    ({"grade": "高一"}, ALL_TERMS, ["1", "5"]),
    ({"grade": "高二", "term": "A"}, ALL_TERMS, ["2"]),
    ({"year": YEAR, "grade": "高三"}, YEAR_TERMS, ["3"]),
    ({"year": YEAR, "term": "A"}, YEAR_TERMS, ["1", "2", "4"]),
    ({"year": YEAR, "term": "A", "grade": "高一"}, YEAR_TERMS, ["1"]),
    ({"year": YEAR, "term": "A", "grade": "高三"}, YEAR_TERMS, []),
    ({"year": "2031-2032", "grade": "高一"}, ["course-only"], []),
    ({"year": "2032-2033"}, ["selection-only"], []),
    ({"year": "2099-2100"}, [], []),
])
async def test_filter_meta_returns_cascading_options_in_one_read(seeded, filters, terms, classes):
    client, reads = seeded
    reads.clear()
    response = await client.get(PATH, params={"scope": "filter", **filters})
    assert response.status_code == 200
    assert response.json() == {"years": YEARS, "terms": terms, "classes": classes}
    assert len(reads) == 1
