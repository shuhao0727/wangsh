"""
XBK（校本课）模块 Pydantic Schemas
"""

from .public_config import XbkPublicConfig, XbkPublicConfigUpdate, XbkPublicMode
from .operations import (
    XbkBatchSelectionItem,
    XbkBatchSelectionRequest,
    XbkBatchSelectionResponse,
    XbkBatchTransferRequest,
    XbkBatchTransferResponse,
    XbkByStudentSelectionUpsert,
    XbkPeriodCloneRequest,
    XbkPeriodCloneResponse,
    XbkTransferConflictItem,
)
from .data import (
    XbkCourseOut,
    XbkCourseUpsert,
    XbkListResponse,
    XbkSelectionOut,
    XbkSelectionUpsert,
    XbkStudentOut,
    XbkStudentStatus,
    XbkStudentUpsert,
)

__all__ = [
    "XbkPublicConfig",
    "XbkPublicConfigUpdate",
    "XbkPublicMode",
    "XbkBatchSelectionItem",
    "XbkBatchSelectionRequest",
    "XbkBatchSelectionResponse",
    "XbkBatchTransferRequest",
    "XbkBatchTransferResponse",
    "XbkByStudentSelectionUpsert",
    "XbkPeriodCloneRequest",
    "XbkPeriodCloneResponse",
    "XbkTransferConflictItem",
    "XbkStudentOut",
    "XbkStudentStatus",
    "XbkStudentUpsert",
    "XbkCourseOut",
    "XbkCourseUpsert",
    "XbkSelectionOut",
    "XbkSelectionUpsert",
    "XbkListResponse",
]
