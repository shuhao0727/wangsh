from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, field_validator

from .academic_year import AcademicYear
from .validation import (
    OptionalText10, OptionalText20, OptionalText50, OptionalText100,
    OptionalText200, Quota, SelectionCode, Text20, Text50, Text200,
)

XbkStudentStatus = Literal["active", "suspended", "exempt"]


class XbkStudentOut(BaseModel):
    id: int
    year: AcademicYear
    term: str
    grade: Optional[str] = None
    class_name: str
    student_no: str
    name: str
    gender: Optional[str] = None
    status: XbkStudentStatus = "active"

    model_config = ConfigDict(from_attributes=True)


class XbkCourseOut(BaseModel):
    id: int
    year: AcademicYear
    term: str
    grade: Optional[str] = None
    course_code: str
    course_name: str
    teacher: Optional[str] = None
    quota: int
    location: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class XbkSelectionOut(BaseModel):
    id: int
    year: AcademicYear
    term: str
    # grade 为写入时的选课快照；筛选与展示以 student_grade（学生当前年级）为准。
    grade: Optional[str] = None
    student_grade: Optional[str] = None
    student_status: Optional[XbkStudentStatus] = None
    student_no: str
    name: Optional[str] = None
    course_code: str

    model_config = ConfigDict(from_attributes=True)


class XbkListResponse(BaseModel):
    total: int
    items: List[dict]


class XbkStudentUpsert(BaseModel):
    year: AcademicYear
    term: Text20
    grade: OptionalText20 = None
    class_name: Text50
    student_no: Text50
    name: Text50
    gender: OptionalText10 = None
    status: XbkStudentStatus = "active"


class XbkCourseUpsert(BaseModel):
    year: AcademicYear
    term: Text20
    grade: OptionalText20 = None
    course_code: Text50
    course_name: Text200
    teacher: OptionalText100 = None
    quota: Quota = 0
    location: OptionalText200 = None

    @field_validator("course_code")
    @classmethod
    def _reject_reserved_course_code(cls, value: str) -> str:
        if value in {"未选", "休学", "免修"}:
            raise ValueError("课程代码不能使用系统保留字（未选、休学、免修）")
        return value


class XbkSelectionUpsert(BaseModel):
    year: AcademicYear
    term: Text20
    grade: OptionalText20 = None
    student_no: Text50
    name: OptionalText50 = None
    course_code: SelectionCode
