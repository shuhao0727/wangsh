"""XBK 批量自动分配纯规划辅助函数（从 operations_service 拆分以控制单文件体量）。"""

from __future__ import annotations

from typing import Optional, Sequence

from app.models import XbkCourse, XbkStudent
from app.schemas.xbk.operations import XbkBatchSelectionItem
from app.services.xbk.grade_scope import normalize_grade
from app.services.xbk.selection_rules import SelectionMutation


def pick_auto_assign_course(
    student: XbkStudent,
    courses: Sequence[XbkCourse],
    used_map: dict[tuple[str, str, str, Optional[str], str], int],
    year: str,
    term: str,
) -> Optional[XbkCourse]:
    """为在读未选学生挑出本班剩余名额最充裕的适龄课程。"""
    st_grade = normalize_grade(student.grade)
    eligible = [
        c for c in courses
        if int(c.quota or 0) > 0
        and (normalize_grade(c.grade) is None or normalize_grade(c.grade) == st_grade)
        and used_map.get((year, term, c.course_code, student.grade, student.class_name), 0) < int(c.quota or 0)
    ]
    if not eligible:
        return None
    return max(
        eligible,
        key=lambda c: (
            (int(c.quota) - used_map.get((year, term, c.course_code, student.grade, student.class_name), 0)) / int(c.quota),
            int(c.quota) - used_map.get((year, term, c.course_code, student.grade, student.class_name), 0),
            -len(c.course_code),
        ),
    )


def plan_auto_assign_items(
    candidates: Sequence[XbkStudent],
    courses: Sequence[XbkCourse],
    used_map: dict[tuple[str, str, str, Optional[str], str], int],
    year: str,
    term: str,
) -> tuple[list[XbkBatchSelectionItem], list[str], list[SelectionMutation]]:
    """生成批量自动分配的预览条目、无课可配告警与待落库变更。"""
    items: list[XbkBatchSelectionItem] = []
    warnings: list[str] = []
    mutations: list[SelectionMutation] = []
    for st in candidates:
        chosen = pick_auto_assign_course(st, courses, used_map, year, term)
        if chosen is None:
            warnings.append(f"{st.student_no}（{st.grade or ''}{st.class_name}）无可选余量课程")
            continue
        bkey = (year, term, chosen.course_code, st.grade, st.class_name)
        used_map[bkey] = used_map.get(bkey, 0) + 1
        items.append(XbkBatchSelectionItem(
            student_no=st.student_no, name=st.name, grade=st.grade,
            class_name=st.class_name, from_course="未选", to_course=chosen.course_code,
        ))
        mutations.append(SelectionMutation(
            {"year": year, "term": term, "student_no": st.student_no, "course_code": chosen.course_code},
            replace_existing=True,
        ))
    return items, warnings, mutations
