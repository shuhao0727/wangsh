"""信息科技公开课目录与管理 API 端点。"""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import require_admin
from app.db.database import get_db
from app.schemas.it.open_lesson import (
    OpenLessonCategoryCreate,
    OpenLessonCategoryOut,
    OpenLessonCategoryUpdate,
    OpenLessonCreate,
    OpenLessonOut,
    OpenLessonUpdate,
    OpenLessonsCatalogResponse,
)
from app.services.it import open_lessons as service


def _no_store(response: Response):
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(prefix="/it/open-lessons", dependencies=[Depends(_no_store)])
admin_router = APIRouter(
    prefix="/admin/it/open-lessons",
    dependencies=[Depends(_no_store), Depends(require_admin)],
)


@router.get("", response_model=OpenLessonsCatalogResponse)
async def get_public_open_lessons(db: AsyncSession = Depends(get_db)):
    return await service.list_public_catalog(db)


@admin_router.get("", response_model=OpenLessonsCatalogResponse)
async def get_admin_open_lessons(db: AsyncSession = Depends(get_db)):
    return await service.list_admin_catalog(db)


@admin_router.post(
    "/categories",
    response_model=OpenLessonCategoryOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_open_lesson_category(
    data: OpenLessonCategoryCreate,
    db: AsyncSession = Depends(get_db),
):
    return await service.create_category(db, data)


@admin_router.put("/categories/{category_id}", response_model=OpenLessonCategoryOut)
async def update_open_lesson_category(
    category_id: int,
    data: OpenLessonCategoryUpdate,
    db: AsyncSession = Depends(get_db),
):
    return await service.update_category(db, category_id, data)


@admin_router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_open_lesson_category(
    category_id: int,
    db: AsyncSession = Depends(get_db),
):
    await service.delete_category(db, category_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@admin_router.post(
    "/lessons",
    response_model=OpenLessonOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_open_lesson(
    data: OpenLessonCreate,
    db: AsyncSession = Depends(get_db),
):
    return await service.create_lesson(db, data)


@admin_router.put("/lessons/{lesson_id}", response_model=OpenLessonOut)
async def update_open_lesson(
    lesson_id: int,
    data: OpenLessonUpdate,
    db: AsyncSession = Depends(get_db),
):
    return await service.update_lesson(db, lesson_id, data)


@admin_router.delete("/lessons/{lesson_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_open_lesson(
    lesson_id: int,
    db: AsyncSession = Depends(get_db),
):
    await service.delete_lesson(db, lesson_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
