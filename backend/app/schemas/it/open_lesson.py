"""信息科技公开课分类与课程 Pydantic Schema。"""

from datetime import datetime
from typing import List, Optional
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
    href: str = Field(..., min_length=1, max_length=500)
    open_in_new_tab: bool = False
    icon_key: str = Field(default="presentation", max_length=48)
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
    def check_href(cls, v: str) -> str:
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
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class OpenLessonsCatalogResponse(BaseModel):
    categories: List[OpenLessonCategoryOut]
    lessons: List[OpenLessonOut]
