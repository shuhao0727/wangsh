"""信息科技公开课分类与课程业务逻辑。"""

import re
import secrets
from typing import Dict, List, Optional

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.it.open_lesson import ItOpenLesson, ItOpenLessonCategory
from app.schemas.it.open_lesson import (
    OpenLessonCategoryCreate,
    OpenLessonCategoryOut,
    OpenLessonCategoryUpdate,
    OpenLessonCreate,
    OpenLessonOut,
    OpenLessonUpdate,
    OpenLessonsCatalogResponse,
)

_SLUG_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


def _normalize_slug(raw_slug: Optional[str], fallback_name: str) -> str:
    candidate = (raw_slug or "").strip().lower()
    if candidate:
        if not _SLUG_PATTERN.match(candidate):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="分类标识仅支持小写字母、数字、下划线和短横线",
            )
        return candidate
    ascii_part = re.sub(r"[^a-z0-9]+", "-", fallback_name.strip().lower()).strip("-")
    if ascii_part and _SLUG_PATTERN.match(ascii_part):
        return ascii_part[:48]
    return f"cat-{secrets.token_hex(4)}"


def _serialize_category(
    cat: ItOpenLessonCategory,
    lesson_count: int = 0,
) -> OpenLessonCategoryOut:
    return OpenLessonCategoryOut(
        id=cat.id,
        slug=cat.slug,
        name=cat.name,
        description=cat.description,
        sort_order=cat.sort_order,
        is_active=cat.is_active,
        lesson_count=lesson_count,
        created_at=cat.created_at,
        updated_at=cat.updated_at,
    )


def _serialize_lesson(
    lesson: ItOpenLesson,
    cat_map: Dict[int, ItOpenLessonCategory],
) -> OpenLessonOut:
    cat = cat_map.get(lesson.category_id) if lesson.category_id is not None else None
    return OpenLessonOut(
        id=lesson.id,
        code=lesson.code,
        category_id=lesson.category_id,
        category_name=cat.name if cat else None,
        category_slug=cat.slug if cat else None,
        title=lesson.title,
        subtitle=lesson.subtitle,
        href=lesson.href,
        open_in_new_tab=lesson.open_in_new_tab,
        icon_key=lesson.icon_key,
        is_builtin=lesson.is_builtin,
        manager_href=lesson.manager_href,
        manager_label=lesson.manager_label,
        sort_order=lesson.sort_order,
        is_enabled=lesson.is_enabled,
        created_at=lesson.created_at,
        updated_at=lesson.updated_at,
    )


async def _ensure_category_exists(db: AsyncSession, category_id: Optional[int]) -> Optional[ItOpenLessonCategory]:
    if category_id is None:
        return None
    cat = await db.get(ItOpenLessonCategory, category_id)
    if cat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="指定的公开课分类不存在")
    return cat


async def list_public_catalog(db: AsyncSession) -> OpenLessonsCatalogResponse:
    categories = (
        await db.execute(
            select(ItOpenLessonCategory)
            .where(ItOpenLessonCategory.is_active.is_(True))
            .order_by(ItOpenLessonCategory.sort_order.asc(), ItOpenLessonCategory.id.asc())
        )
    ).scalars().all()
    lessons = (
        await db.execute(
            select(ItOpenLesson)
            .where(ItOpenLesson.is_enabled.is_(True))
            .order_by(ItOpenLesson.sort_order.asc(), ItOpenLesson.id.asc())
        )
    ).scalars().all()

    active_cat_map = {cat.id: cat for cat in categories}
    counts: Dict[int, int] = {}
    visible_lessons: List[OpenLessonOut] = []
    for lesson in lessons:
        # 仅统计属于已启用分类的课程；未分类课程仍可展示
        if lesson.category_id is not None and lesson.category_id not in active_cat_map:
            continue
        if lesson.category_id is not None:
            counts[lesson.category_id] = counts.get(lesson.category_id, 0) + 1
        visible_lessons.append(_serialize_lesson(lesson, active_cat_map))

    return OpenLessonsCatalogResponse(
        categories=[_serialize_category(cat, counts.get(cat.id, 0)) for cat in categories],
        lessons=visible_lessons,
    )


async def list_admin_catalog(db: AsyncSession) -> OpenLessonsCatalogResponse:
    categories = (
        await db.execute(
            select(ItOpenLessonCategory).order_by(
                ItOpenLessonCategory.sort_order.asc(), ItOpenLessonCategory.id.asc()
            )
        )
    ).scalars().all()
    lessons = (
        await db.execute(
            select(ItOpenLesson).order_by(ItOpenLesson.sort_order.asc(), ItOpenLesson.id.asc())
        )
    ).scalars().all()

    count_rows = (
        await db.execute(
            select(ItOpenLesson.category_id, func.count(ItOpenLesson.id))
            .where(ItOpenLesson.category_id.is_not(None))
            .group_by(ItOpenLesson.category_id)
        )
    ).all()
    counts = {row[0]: int(row[1]) for row in count_rows}
    cat_map = {cat.id: cat for cat in categories}

    return OpenLessonsCatalogResponse(
        categories=[_serialize_category(cat, counts.get(cat.id, 0)) for cat in categories],
        lessons=[_serialize_lesson(lesson, cat_map) for lesson in lessons],
    )


async def create_category(db: AsyncSession, data: OpenLessonCategoryCreate) -> OpenLessonCategoryOut:
    slug = _normalize_slug(data.slug, data.name)
    cat = ItOpenLessonCategory(
        slug=slug,
        name=data.name,
        description=(data.description or "").strip() or None,
        sort_order=data.sort_order,
        is_active=data.is_active,
    )
    db.add(cat)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="分类名称或标识已存在") from exc
    await db.refresh(cat)
    return _serialize_category(cat, 0)


async def update_category(
    db: AsyncSession,
    category_id: int,
    data: OpenLessonCategoryUpdate,
) -> OpenLessonCategoryOut:
    cat = await db.get(ItOpenLessonCategory, category_id)
    if cat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="分类不存在")
    if data.name is not None:
        cat.name = data.name
    if data.slug is not None:
        cat.slug = _normalize_slug(data.slug, cat.name)
    if data.description is not None:
        cat.description = data.description.strip() or None
    if data.sort_order is not None:
        cat.sort_order = data.sort_order
    if data.is_active is not None:
        cat.is_active = data.is_active
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="分类名称或标识已存在") from exc
    await db.refresh(cat)
    count = int(
        (
            await db.scalar(
                select(func.count(ItOpenLesson.id)).where(ItOpenLesson.category_id == cat.id)
            )
        )
        or 0
    )
    return _serialize_category(cat, count)


async def delete_category(db: AsyncSession, category_id: int) -> None:
    cat = await db.get(ItOpenLessonCategory, category_id)
    if cat is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="分类不存在")
    await db.execute(
        update(ItOpenLesson)
        .where(ItOpenLesson.category_id == category_id)
        .values(category_id=None)
    )
    await db.delete(cat)
    await db.commit()


async def create_lesson(db: AsyncSession, data: OpenLessonCreate) -> OpenLessonOut:
    cat = await _ensure_category_exists(db, data.category_id)
    lesson = ItOpenLesson(
        code=f"custom_{secrets.token_hex(6)}",
        category_id=data.category_id,
        title=data.title,
        subtitle=(data.subtitle or "").strip() or None,
        href=data.href,
        open_in_new_tab=data.open_in_new_tab,
        icon_key=data.icon_key,
        is_builtin=False,
        sort_order=data.sort_order,
        is_enabled=data.is_enabled,
    )
    db.add(lesson)
    await db.commit()
    await db.refresh(lesson)
    cat_map = {cat.id: cat} if cat else {}
    return _serialize_lesson(lesson, cat_map)


async def update_lesson(
    db: AsyncSession,
    lesson_id: int,
    data: OpenLessonUpdate,
) -> OpenLessonOut:
    lesson = await db.get(ItOpenLesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="公开课不存在")

    if data.clear_category:
        lesson.category_id = None
    elif data.category_id is not None:
        await _ensure_category_exists(db, data.category_id)
        lesson.category_id = data.category_id

    if data.title is not None:
        lesson.title = data.title
    if data.subtitle is not None:
        lesson.subtitle = data.subtitle.strip() or None
    if data.href is not None and not lesson.is_builtin:
        lesson.href = data.href
    if data.open_in_new_tab is not None:
        lesson.open_in_new_tab = data.open_in_new_tab
    if data.icon_key is not None:
        lesson.icon_key = data.icon_key
    if data.sort_order is not None:
        lesson.sort_order = data.sort_order
    if data.is_enabled is not None:
        lesson.is_enabled = data.is_enabled

    await db.commit()
    await db.refresh(lesson)
    cat = await db.get(ItOpenLessonCategory, lesson.category_id) if lesson.category_id else None
    return _serialize_lesson(lesson, {cat.id: cat} if cat else {})


async def delete_lesson(db: AsyncSession, lesson_id: int) -> None:
    lesson = await db.get(ItOpenLesson, lesson_id)
    if lesson is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="公开课不存在")
    if lesson.is_builtin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="内置互动公开课不支持删除，可将其设为停用",
        )
    await db.delete(lesson)
    await db.commit()
