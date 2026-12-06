"""信息科技公开课分类与课程服务单元测试（SQLite 内存隔离）。"""

import asyncio
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.db.database import Base
from app.models.it.open_lesson import (
    ItOpenLesson,
    ItOpenLessonBatch,
    ItOpenLessonCategory,
    ItOpenLessonSubmission,
)
from app.schemas.it.open_lesson import (
    OpenLessonCategoryCreate,
    OpenLessonCategoryUpdate,
    OpenLessonCreate,
    OpenLessonUpdate,
)
from app.services.it import open_lessons as service


async def _make_session_factory():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(
            Base.metadata.create_all,
            tables=[
                ItOpenLessonCategory.__table__,
                ItOpenLesson.__table__,
                ItOpenLessonBatch.__table__,
                ItOpenLessonSubmission.__table__,
            ],
        )
    return engine, async_sessionmaker(engine, expire_on_commit=False)


def test_open_lesson_category_and_lesson_crud():
    async def run():
        engine, factory = await _make_session_factory()
        try:
            async with factory() as db:
                ai = await service.create_category(
                    db,
                    OpenLessonCategoryCreate(name="AI", slug="ai", sort_order=10),
                )
                py = await service.create_category(
                    db,
                    OpenLessonCategoryCreate(name="Python", sort_order=20),
                )
                assert ai.slug == "ai"
                assert py.slug == "python"

                lesson = await service.create_lesson(
                    db,
                    OpenLessonCreate(
                        title="大模型体验课",
                        subtitle="提示词与函数调用",
                        category_id=ai.id,
                        href="/games/ai-demo",
                        icon_key="sparkles",
                        sort_order=10,
                    ),
                )
                assert lesson.category_name == "AI"
                assert lesson.is_builtin is False

                pub = await service.list_public_catalog(db)
                assert len(pub.categories) == 2
                assert pub.categories[0].lesson_count == 1
                assert len(pub.lessons) == 1

                # 停用分类后，公共目录不再展示该分类及其课程
                await service.update_category(db, ai.id, OpenLessonCategoryUpdate(is_active=False))
                pub_after = await service.list_public_catalog(db)
                assert [c.slug for c in pub_after.categories] == ["python"]
                assert pub_after.lessons == []

                # 重新启用并移动课程到 Python
                await service.update_category(db, ai.id, OpenLessonCategoryUpdate(is_active=True))
                moved = await service.update_lesson(db, lesson.id, OpenLessonUpdate(category_id=py.id))
                assert moved.category_slug == "python"

                # 删除分类后，课程归属变为未分类而非级联删除
                await service.delete_category(db, py.id)
                admin_cat = await service.list_admin_catalog(db)
                assert len(admin_cat.lessons) == 1
                assert admin_cat.lessons[0].category_id is None

                # 删除自定义课程成功
                await service.delete_lesson(db, lesson.id)
                assert (await service.list_admin_catalog(db)).lessons == []
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_builtin_lesson_cannot_be_deleted_and_href_is_protected():
    async def run():
        engine, factory = await _make_session_factory()
        try:
            async with factory() as db:
                builtin = ItOpenLesson(
                    code="it_open_knn",
                    title="KNN 运动习惯采集",
                    href="/games/knn",
                    is_builtin=True,
                    is_enabled=True,
                )
                db.add(builtin)
                await db.commit()
                await db.refresh(builtin)

                # 内置课不能修改 href，但可停用和改标题
                updated = await service.update_lesson(
                    db,
                    builtin.id,
                    OpenLessonUpdate(title="KNN 互动课", href="/evil", is_enabled=False),
                )
                assert updated.title == "KNN 互动课"
                assert updated.href == "/games/knn"
                assert updated.is_enabled is False

                try:
                    await service.delete_lesson(db, builtin.id)
                    assert False, "内置公开课应禁止删除"
                except HTTPException as exc:
                    assert exc.status_code == 400
        finally:
            await engine.dispose()

    asyncio.run(run())


def test_open_lesson_rejects_unsafe_href():
    for bad in ("javascript:alert(1)", "//evil.com/x", "data:text/html,hi", "ftp://a.com"):
        try:
            OpenLessonCreate(title="测试", href=bad)
            assert False, f"应拒绝非法链接: {bad}"
        except ValidationError:
            pass
