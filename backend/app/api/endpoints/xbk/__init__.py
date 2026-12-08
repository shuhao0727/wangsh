"""
XBK（校本课）模块 API 端点
"""

from fastapi import APIRouter

from app.api.endpoints.xbk.public_config import router as public_config_router
from app.api.endpoints.xbk.public_lookup import router as public_lookup_router
from app.api.endpoints.xbk.students import router as students_router
from app.api.endpoints.xbk.courses import router as courses_router
from app.api.endpoints.xbk.selections import router as selections_router
from app.api.endpoints.xbk.bulk_ops import router as bulk_ops_router
from app.api.endpoints.xbk.operations import router as operations_router
from app.api.endpoints.xbk.analysis import router as analysis_router
from app.api.endpoints.xbk.import_export import router as import_export_router
from app.api.endpoints.xbk.exports import router as exports_router
from app.api.endpoints.xbk.course_selection_workbook import router as course_selection_workbook_router


router = APIRouter()

router.include_router(public_config_router, tags=["xbk"], prefix="/public-config")
router.include_router(public_lookup_router, tags=["xbk"], prefix="/public")
# 静态子路径（如 PUT /selections/by-student）必须先于带路径参数的 selections/{selection_id} 注册。
router.include_router(operations_router, tags=["xbk"], prefix="/data")
router.include_router(students_router, tags=["xbk"], prefix="/data")
router.include_router(courses_router, tags=["xbk"], prefix="/data")
router.include_router(selections_router, tags=["xbk"], prefix="/data")
router.include_router(bulk_ops_router, tags=["xbk"], prefix="/data")
# 分析 & 导入导出
router.include_router(analysis_router, tags=["xbk"], prefix="/analysis")
router.include_router(import_export_router, tags=["xbk"], prefix="")
router.include_router(exports_router, tags=["xbk"], prefix="")

router.include_router(course_selection_workbook_router, tags=["xbk"])
