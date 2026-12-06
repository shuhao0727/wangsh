"""信息科技公开课分类、课程托管、通用中转与调试工作台 Schema。"""

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


_ALLOWED_ICONS = frozenset({
    "sparkles",
    "lock",
    "clipboard",
    "code",
    "cpu",
    "book",
    "globe",
    "presentation",
    "compass",
    "flask",
})


def _validate_safe_href(value: str) -> str:
    href = (value or "").strip()
    if not href:
        raise ValueError("课程链接不能为空")
    if any(ord(ch) < 32 for ch in href) or "\\" in href:
        raise ValueError("课程链接包含非法字符")
    if href.startswith("/"):
        if href.startswith("//"):
            raise ValueError("站内路径不能以 // 开头")
        return href
    lower = href.lower()
    if lower.startswith("https://") or lower.startswith("http://"):
        return href
    raise ValueError("课程链接必须为站内路径（/ 开头）或 http(s):// 地址")


def _validate_icon_key(value: str) -> str:
    key = (value or "presentation").strip().lower()
    if key not in _ALLOWED_ICONS:
        return "presentation"
    return key


class OpenLessonCategoryCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    slug: Optional[str] = Field(default=None, max_length=64)
    description: Optional[str] = Field(default=None, max_length=240)
    sort_order: int = Field(default=0, ge=-9999, le=9999)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        text = v.strip()
        if not text:
            raise ValueError("分类名称不能为空")
        return text


class OpenLessonCategoryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=64)
    slug: Optional[str] = Field(default=None, max_length=64)
    description: Optional[str] = Field(default=None, max_length=240)
    sort_order: Optional[int] = Field(default=None, ge=-9999, le=9999)
    is_active: Optional[bool] = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        text = v.strip()
        if not text:
            raise ValueError("分类名称不能为空")
        return text


class OpenLessonCategoryOut(BaseModel):
    id: int
    slug: str
    name: str
    description: Optional[str] = None
    sort_order: int
    is_active: bool
    lesson_count: int = 0
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class OpenLessonCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    subtitle: Optional[str] = Field(default=None, max_length=240)
    category_id: Optional[int] = None
    lesson_type: Literal["link", "package"] = "link"
    href: Optional[str] = Field(default=None, max_length=500)
    open_in_new_tab: bool = False
    icon_key: str = Field(default="presentation", max_length=48)
    tutor_agent_id: Optional[int] = None
    sort_order: int = Field(default=0, ge=-9999, le=9999)
    is_enabled: bool = True

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: str) -> str:
        text = v.strip()
        if not text:
            raise ValueError("公开课名称不能为空")
        return text

    @field_validator("href")
    @classmethod
    def check_href(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        return _validate_safe_href(v)

    @field_validator("icon_key")
    @classmethod
    def check_icon(cls, v: str) -> str:
        return _validate_icon_key(v)


class OpenLessonUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=120)
    subtitle: Optional[str] = Field(default=None, max_length=240)
    category_id: Optional[int] = None
    clear_category: bool = False
    href: Optional[str] = Field(default=None, min_length=1, max_length=500)
    open_in_new_tab: Optional[bool] = None
    icon_key: Optional[str] = Field(default=None, max_length=48)
    student_entry: Optional[str] = Field(default=None, max_length=255)
    teacher_entry: Optional[str] = Field(default=None, max_length=255)
    clear_teacher_entry: bool = False
    tutor_agent_id: Optional[int] = None
    clear_tutor_agent: bool = False
    sort_order: Optional[int] = Field(default=None, ge=-9999, le=9999)
    is_enabled: Optional[bool] = None

    @field_validator("title")
    @classmethod
    def clean_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        text = v.strip()
        if not text:
            raise ValueError("公开课名称不能为空")
        return text

    @field_validator("href")
    @classmethod
    def check_href(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _validate_safe_href(v)

    @field_validator("icon_key")
    @classmethod
    def check_icon(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _validate_icon_key(v)


class OpenLessonOut(BaseModel):
    id: int
    code: str
    category_id: Optional[int] = None
    category_name: Optional[str] = None
    category_slug: Optional[str] = None
    title: str
    subtitle: Optional[str] = None
    href: str
    open_in_new_tab: bool
    icon_key: str
    is_builtin: bool
    manager_href: Optional[str] = None
    manager_label: Optional[str] = None
    sort_order: int
    is_enabled: bool
    lesson_type: str = "link"
    package_version: int = 0
    student_entry: Optional[str] = None
    teacher_entry: Optional[str] = None
    tutor_agent_id: Optional[int] = None
    tutor_agent_name: Optional[str] = None
    active_batch_id: Optional[int] = None
    hosted_student_url: Optional[str] = None
    hosted_teacher_url: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class OpenLessonsCatalogResponse(BaseModel):
    categories: List[OpenLessonCategoryOut]
    lessons: List[OpenLessonOut]


class OpenLessonBindableAgent(BaseModel):
    id: int
    name: str
    agent_type: str
    model_name: Optional[str] = None
    is_active: bool


class RelayPushRequest(BaseModel):
    student_name: Optional[str] = Field(default=None, max_length=80)
    client_id: Optional[str] = Field(default=None, max_length=64)
    payload: Any = Field(default_factory=dict)


class RelayStateUpdateRequest(BaseModel):
    state: Dict[str, Any] = Field(default_factory=dict)
    merge: bool = False
    batch_id: Optional[int] = None


class RelayBatchCreateRequest(BaseModel):
    label: str = Field(..., min_length=1, max_length=120)
    activate: bool = True


class RelayBatchActivateRequest(BaseModel):
    batch_id: int


class RelayTutorMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=4000)


class RelayTutorChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    history: List[RelayTutorMessage] = Field(default_factory=list, max_length=32)
    client_id: Optional[str] = Field(default=None, max_length=64)


class StudioPatchItem(BaseModel):
    file: str = Field(..., min_length=1, max_length=255)
    find: str = Field(..., min_length=1)
    replace: str = Field(default="")
    reason: Optional[str] = None


class StudioApplyPatchesRequest(BaseModel):
    patches: List[StudioPatchItem] = Field(..., min_length=1, max_length=30)


class StudioSaveFileRequest(BaseModel):
    path: str = Field(..., min_length=1, max_length=255)
    content: str


class StudioAiDebugRequest(BaseModel):
    agent_id: int
    instruction: str = Field(..., min_length=1, max_length=4000)
    target_files: List[str] = Field(default_factory=list)
    console_logs: Optional[str] = Field(default=None, max_length=4000)


class StudioRestoreRequest(BaseModel):
    target: Literal["prev", "orig"] = "prev"
