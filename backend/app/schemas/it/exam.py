"""信息技术会考题库与智能阅卷系统 — Pydantic Schemas"""

from datetime import datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class KnowledgePointItem(BaseModel):
    id: int
    code: str
    module_name: str
    title: str
    category: str
    summary_md: str
    sort_order: int
    question_count: int = 0


class KnowledgePointUpdate(BaseModel):
    module_name: Optional[str] = None
    title: Optional[str] = None
    category: Optional[str] = None
    summary_md: Optional[str] = None
    sort_order: Optional[int] = None


class QuestionPublicItem(BaseModel):
    id: int
    section_type: str
    question_type: str
    title: str
    knowledge_tag: Optional[str] = None
    difficulty: int = 2
    score: int = 2
    stem_md: str
    code_template: Optional[str] = None
    options_json: Optional[Any] = None
    source_refs: list[str] = Field(default_factory=list)
    appear_count: int = 1
    asset_filename: Optional[str] = None
    has_asset: bool = False
    blank_labels: list[str] = Field(default_factory=list)


class QuestionAdminItem(QuestionPublicItem):
    content_hash: str
    answer_json: Any
    grading_rubric_json: Optional[Any] = None
    analysis_md: Optional[str] = None
    is_active: bool = True
    created_at: Optional[datetime] = None


class QuestionCreateOrUpdate(BaseModel):
    section_type: Literal["choice", "operation", "comprehensive"]
    question_type: Literal["single", "op_python", "op_excel", "op_access", "composite"]
    title: str = Field(..., min_length=1, max_length=255)
    knowledge_tag: Optional[str] = None
    difficulty: int = Field(2, ge=1, le=5)
    score: int = Field(2, ge=1, le=100)
    stem_md: str = Field(..., min_length=1)
    code_template: Optional[str] = None
    options_json: Optional[Any] = None
    answer_json: Any
    grading_rubric_json: Optional[Any] = None
    analysis_md: Optional[str] = None
    is_active: bool = True


class DrawPracticeRequest(BaseModel):
    mode: Literal["choice", "operation", "comprehensive", "mock_random", "mock_paper", "wrong_retry"] = Field(
        ...,
        description="choice | operation | comprehensive | mock_random | mock_paper | wrong_retry",
    )
    question_id: Optional[int] = Field(None, ge=1, description="错题重练时可指定精确题号 ID")
    question_type: Optional[str] = Field(None, description="可选过滤：op_python | op_excel | op_access")
    knowledge_tag: Optional[str] = None
    paper_code: Optional[str] = None
    count: int = Field(10, ge=1, le=50)


class SingleQuestionCheckRequest(BaseModel):
    question_id: int
    answer: Any
    base_revision: Optional[int] = Field(None, ge=0)
    client_seq: Optional[int] = Field(None, ge=0)
    client_session_id: Optional[str] = Field(None, max_length=64)


class SaveDraftRequest(BaseModel):
    duration_seconds: int = Field(0, ge=0)
    answers: dict[str, Any] = Field(default_factory=dict)
    flagged_ids: list[int] = Field(default_factory=list)
    current_index: Optional[int] = Field(None, ge=0)
    base_revision: Optional[int] = Field(None, ge=0)
    draft_revision: Optional[int] = Field(None, ge=0)
    client_seq: Optional[int] = Field(None, ge=0)
    client_session_id: Optional[str] = Field(None, max_length=64)


class SubmitAttemptRequest(BaseModel):
    duration_seconds: int = Field(0, ge=0)
    answers: dict[str, Any] = Field(default_factory=dict)
    base_revision: Optional[int] = Field(None, ge=0)
    client_seq: Optional[int] = Field(None, ge=0)
    client_session_id: Optional[str] = Field(None, max_length=64)


class ExamConfigUpdate(BaseModel):
    agent_id: Optional[int] = None
    enable_ai_grading: bool = True


class AcceptAnswerRequest(BaseModel):
    answer_text: str = Field(..., min_length=1, max_length=200)
    blank_index: Optional[int] = Field(1, ge=1, le=10)
    sub_number: Optional[int] = Field(None, ge=1, le=20)
