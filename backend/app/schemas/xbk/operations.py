"""XBK 教务批量操作、转班与跨学期复制 Pydantic 模型。"""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from .academic_year import AcademicYear
from .validation import OptionalText20, OptionalText50, SelectionCode, Text20, Text50


class XbkByStudentSelectionUpsert(BaseModel):
    year: AcademicYear
    term: Text20
    student_no: Text50
    course_code: SelectionCode


class XbkBatchSelectionRequest(BaseModel):
    year: AcademicYear
    term: Text20
    action: Literal["assign", "swap", "reassign_course", "auto_assign"]
    student_nos: List[Text50] = Field(default_factory=list)
    target_course_code: OptionalText50 = None
    source_course_code: OptionalText50 = None
    grade: OptionalText20 = None
    class_name: OptionalText50 = None
    dry_run: bool = False


class XbkBatchSelectionItem(BaseModel):
    student_no: str
    name: str
    grade: Optional[str] = None
    class_name: str
    from_course: Optional[str] = None
    to_course: str


class XbkBatchSelectionResponse(BaseModel):
    action: str
    dry_run: bool
    total_candidates: int
    affected: int
    inserted: int
    updated: int
    skipped: int
    items: List[XbkBatchSelectionItem] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class XbkBatchTransferRequest(BaseModel):
    year: AcademicYear
    term: Text20
    student_nos: List[Text50] = Field(..., min_length=1)
    target_class_name: Text50
    target_grade: OptionalText20 = None
    on_capacity_conflict: Literal["reject", "unselect"] = "reject"
    dry_run: bool = False


class XbkTransferConflictItem(BaseModel):
    student_no: str
    name: str
    current_course: str
    reason: str


class XbkBatchTransferResponse(BaseModel):
    dry_run: bool
    moved: int
    unselected: int
    unchanged: int
    conflicts: List[XbkTransferConflictItem] = Field(default_factory=list)


class XbkPeriodCloneRequest(BaseModel):
    source_year: AcademicYear
    source_term: Text20
    target_year: AcademicYear
    target_term: Text20
    include_students: bool = True
    include_courses: bool = True
    promote_grade: bool = False
    conflict_policy: Literal["skip", "overwrite"] = "skip"
    dry_run: bool = False


class XbkPeriodCloneResponse(BaseModel):
    dry_run: bool
    students_copied: int
    students_overwritten: int
    students_skipped: int
    graduated_skipped: int
    courses_copied: int
    courses_overwritten: int
    courses_skipped: int
    warnings: List[str] = Field(default_factory=list)
