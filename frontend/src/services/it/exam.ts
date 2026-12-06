import { api } from "@services";

export interface KnowledgePointItem {
  id: number;
  code: string;
  module_name: string;
  title: string;
  category: string;
  summary_md: string;
  sort_order: number;
  question_count?: number;
}

export interface PaperSummaryItem {
  id: number;
  code: string;
  title: string;
  year_label: string;
  duration_minutes: number;
  total_score: number;
  question_count: number;
}

export interface ActiveMockSummary {
  attempt_id: number;
  mode: string;
  title: string;
  paper_code?: string | null;
  total_questions: number;
  answered_count: number;
  duration_seconds: number;
  elapsed_seconds?: number;
  duration_minutes?: number;
  remaining_seconds?: number | null;
  draft_revision?: number;
  started_at: string;
}

export interface ExamOverviewResponse {
  bank_stats: {
    choice: number;
    operation: number;
    op_python: number;
    op_excel: number;
    op_access: number;
    comprehensive: number;
    total_unique: number;
    total_raw_appearances: number;
  };
  knowledge_points: KnowledgePointItem[];
  papers: PaperSummaryItem[];
  student_summary: {
    practiced_questions: number;
    wrong_book_count: number;
    mock_attempt_count: number;
    best_mock_score: number;
    avg_mock_score: number;
  };
  active_mock_attempt?: ActiveMockSummary | null;
  active_drafts?: Record<string, ActiveMockSummary>;
  active_attempt_ids?: number[];
}

export interface ExamOptionItem {
  label: string;
  text: string;
}

export interface ExamSubQuestion {
  sub_number: number;
  type: "single" | "multiple" | "judge" | "fill" | "list";
  score: number;
  stem: string;
  options?: ExamOptionItem[];
  blank_count?: number;
  knowledge_point?: string;
}

export interface ExamRubricStepHint {
  index: number;
  desc: string;
  score: number;
}

export interface ExamQuestionPublic {
  id: number;
  section_type: "choice" | "operation" | "comprehensive";
  question_type: "single" | "op_python" | "op_excel" | "op_access" | "composite";
  title: string;
  knowledge_tag?: string;
  difficulty: number;
  score: number;
  stem_md: string;
  code_template?: string | null;
  options_json?: ExamOptionItem[] | ExamSubQuestion[] | null;
  source_refs: string[];
  appear_count: number;
  asset_filename?: string | null;
  has_asset: boolean;
  blank_labels: string[];
  rubric_steps?: ExamRubricStepHint[];
  analysis_md?: string;
  answer_json?: unknown;
}

export interface ExamAdminQuestion extends ExamQuestionPublic {
  content_hash: string;
  grading_rubric_json?: unknown;
  is_active: boolean;
  created_at?: string;
}

export type ExamAnswerValue =
  | string
  | boolean
  | string[]
  | Record<string, string | boolean | string[] | number>
  | { uploaded_filename: string; file_retained?: boolean; graded?: boolean };

export interface DrawExamResponse {
  attempt_id: number;
  mode: string;
  title: string;
  total_score: number;
  duration_minutes: number;
  elapsed_seconds?: number;
  remaining_seconds?: number | null;
  started_at?: string;
  draft_revision?: number;
  questions: ExamQuestionPublic[];
  draft_answers?: Record<string, ExamAnswerValue>;
  question_writers?: Record<string, { session: string | null; seq: number | null; rev: number }>;
  graded_items?: Record<string, QuestionGradeResult>;
  flagged_ids?: number[];
  current_index?: number;
}

export interface QuestionGradeResult {
  question_id: number;
  section_type: string;
  question_type: string;
  earned_score: number;
  max_score: number;
  is_correct: boolean;
  student_answer?: unknown;
  correct_answer?: unknown;
  blank_results?: Array<{
    index: number;
    label: string;
    student_value: string;
    expected_values: string[];
    earned_score: number;
    max_score: number;
    is_correct: boolean;
    comment: string;
  }>;
  step_results?: Array<{
    index: number;
    desc: string;
    earned_score: number;
    max_score: number;
    is_correct: boolean;
    comment: string;
  }>;
  sub_results?: Array<{
    sub_number: number;
    type: string;
    student_answer: unknown;
    correct_answer: unknown;
    earned_score: number;
    max_score: number;
    is_correct: boolean;
    explanation: string;
    knowledge_point?: string;
  }>;
  feedback: string;
  analysis_md: string;
  knowledge_tag?: string;
  mock_blind_recorded?: boolean;
  uploaded_filename?: string;
  draft_revision?: number;
  stale_base_revision?: boolean;
}

export interface SaveDraftPayload {
  duration_seconds: number;
  answers: Record<string, ExamAnswerValue>;
  flagged_ids: number[];
  current_index?: number;
  base_revision?: number;
  draft_revision?: number;
  client_seq?: number;
  client_session_id?: string;
}

export interface SaveDraftResponse {
  saved: boolean;
  applied?: boolean;
  stale?: boolean;
  reason?: string;
  protected_question_ids?: number[];
  attempt_id: number;
  duration_seconds: number;
  elapsed_seconds?: number;
  remaining_seconds?: number | null;
  draft_revision?: number;
}

export interface SubmitAttemptResponse {
  attempt_id: number;
  title: string;
  mode: string;
  status: string;
  earned_score: number;
  total_score: number;
  duration_seconds: number;
  ai_summary: string;
  section_breakdown: Record<string, { earned: number; total: number }>;
  graded_items: QuestionGradeResult[];
  submitted_answers?: Record<string, ExamAnswerValue>;
  auto_settled_timeout?: boolean;
}

export interface AttemptDetailResponse {
  attempt_id: number;
  status?: string;
  title: string;
  mode: string;
  paper_code?: string | null;
  earned_score: number;
  total_score: number;
  duration_seconds: number;
  ai_summary?: string | null;
  section_breakdown: Record<string, { earned: number; total: number }>;
  started_at?: string | null;
  submitted_at?: string | null;
  items: Array<{
    order: number;
    question: ExamQuestionPublic;
    student_answer?: unknown;
    grade?: QuestionGradeResult | null;
  }>;
}

export interface StudentRecordsResponse {
  attempts: Array<{
    id: number;
    mode: string;
    paper_code?: string;
    title: string;
    earned_score: number;
    total_score: number;
    duration_seconds: number;
    ai_summary?: string;
    submitted_at: string;
  }>;
  module_mastery: Array<{
    module: string;
    practiced: number;
    mastered: number;
    rate: number;
  }>;
  wrong_book: Array<{
    question_id: number;
    title: string;
    section_type: string;
    question_type: string;
    knowledge_tag?: string;
    last_score: number;
    max_score: number;
    wrong_count: number;
    last_feedback?: string;
    last_practiced_at: string;
  }>;
}

export interface AdminExamConfigResponse {
  agent_id: number | null;
  enable_ai_grading: boolean;
  bound_agent: { id: number; name: string; agent_type: string; model_name?: string; is_active?: boolean } | null;
  available_agents: Array<{ id: number; name: string; agent_type: string; model_name?: string; is_active?: boolean }>;
}

export interface AdminAnalyticsResponse {
  summary: {
    total_submissions: number;
    avg_score_percent: number;
    max_score_percent: number;
    pass_rate: number;
  };
  available_classes: Array<{ study_year: string; class_name: string }>;
  study_years: string[];
  student_records: Array<{
    attempt_id: number;
    user_id: number;
    student_id: string;
    full_name: string;
    class_name: string;
    study_year: string;
    mode: string;
    title: string;
    earned_score: number;
    total_score: number;
    score_percent: number;
    duration_seconds: number;
    ai_summary?: string | null;
    submitted_at: string;
  }>;
  total_records?: number;
  page?: number;
  page_size?: number;
  top_wrong_questions: Array<{
    question_id: number;
    title: string;
    section_type: string;
    question_type: string;
    knowledge_tag?: string | null;
    wrong_count: number;
    attempt_count: number;
  }>;
  module_mastery: Array<{
    module: string;
    attempts: number;
    rate: number;
  }>;
  daily_trend: Array<{
    date: string;
    avg_percent: number;
    count: number;
  }>;
}

export interface AdminQuestionUpsertPayload {
  section_type: "choice" | "operation" | "comprehensive";
  question_type: "single" | "op_python" | "op_excel" | "op_access" | "composite";
  title: string;
  knowledge_tag?: string | null;
  difficulty: number;
  score: number;
  stem_md: string;
  code_template?: string | null;
  options_json?: unknown;
  answer_json: unknown;
  grading_rubric_json?: unknown;
  analysis_md?: string | null;
  is_active: boolean;
}

function triggerBlobDownload(blobData: BlobPart, fallbackFilename: string): void {
  const blob = new Blob([blobData]);
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", fallbackFilename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

// 会考试卷/答卷详情含多题内联 Base64 图片，外网/弱网传输易超全局 15s 默认阈值；
// 单题/整卷判分与 Office 附件上传可能触发 AI 阅卷，需要更长超时窗口。
const EXAM_PAYLOAD_TIMEOUT_MS = 60_000;
const EXAM_GRADING_TIMEOUT_MS = 120_000;

export const itExamApi = {
  async getOverview(): Promise<ExamOverviewResponse> {
    const res = await api.client.get<ExamOverviewResponse>("/it/exam/overview");
    return res.data;
  },

  async draw(payload: {
    mode: string;
    question_id?: number;
    question_type?: string;
    knowledge_tag?: string;
    paper_code?: string;
    count?: number;
  }): Promise<DrawExamResponse> {
    const res = await api.client.post<DrawExamResponse>("/it/exam/draw", payload, {
      timeout: EXAM_PAYLOAD_TIMEOUT_MS,
    });
    return res.data;
  },

  async getActiveAttempt(
    mode?: string,
    attemptId?: number,
    options?: { silent?: boolean },
  ): Promise<DrawExamResponse | null> {
    const params: Record<string, string | number> = {};
    if (mode) params.mode = mode;
    if (typeof attemptId === "number") params.attempt_id = attemptId;
    const res = await api.client.get<{ attempt: DrawExamResponse | null }>(
      "/it/exam/attempts/active",
      {
        params: Object.keys(params).length > 0 ? params : undefined,
        timeout: EXAM_PAYLOAD_TIMEOUT_MS,
        silent: options?.silent ?? true,
      } as import("axios").AxiosRequestConfig & { silent?: boolean },
    );
    return res.data.attempt;
  },

  async saveDraft(
    attemptId: number,
    payload: SaveDraftPayload,
    options?: { signal?: AbortSignal },
  ): Promise<SaveDraftResponse> {
    const res = await api.client.post<SaveDraftResponse>(
      "/it/exam/attempts/" + attemptId + "/save-draft",
      payload,
      options?.signal ? { signal: options.signal } : undefined,
    );
    return res.data;
  },

  async discardAttempt(attemptId: number): Promise<{ discarded: boolean; attempt_id: number }> {
    const res = await api.client.delete<{ discarded: boolean; attempt_id: number }>("/it/exam/attempts/" + attemptId);
    return res.data;
  },

  async getAttemptDetail(
    attemptId: number,
    options?: { silent?: boolean },
  ): Promise<AttemptDetailResponse> {
    const res = await api.client.get<AttemptDetailResponse>(
      "/it/exam/attempts/" + attemptId,
      {
        timeout: EXAM_PAYLOAD_TIMEOUT_MS,
        silent: options?.silent ?? true,
      } as import("axios").AxiosRequestConfig & { silent?: boolean },
    );
    return res.data;
  },

  async downloadAsset(questionId: number, fallbackFilename: string, attemptId?: number): Promise<void> {
    const res = await api.client.get<Blob>("/it/exam/questions/" + questionId + "/asset", {
      params: attemptId ? { attempt_id: attemptId } : undefined,
      responseType: "blob",
      timeout: EXAM_PAYLOAD_TIMEOUT_MS,
    });
    triggerBlobDownload(res.data, fallbackFilename || "question_" + questionId + "_asset");
  },

  async checkQuestion(
    questionId: number,
    answer: ExamAnswerValue,
    attemptId?: number,
    options?: { base_revision?: number; client_seq?: number; client_session_id?: string },
  ): Promise<QuestionGradeResult> {
    const body: Record<string, unknown> = { question_id: questionId, answer };
    if (typeof options?.base_revision === "number") body.base_revision = options.base_revision;
    if (typeof options?.client_seq === "number") body.client_seq = options.client_seq;
    if (options?.client_session_id) body.client_session_id = options.client_session_id;
    const res = await api.client.post<QuestionGradeResult>(
      "/it/exam/questions/" + questionId + "/check",
      body,
      {
        params: attemptId ? { attempt_id: attemptId } : undefined,
        timeout: EXAM_GRADING_TIMEOUT_MS,
      },
    );
    return res.data;
  },

  async uploadGradeOffice(
    questionId: number,
    file: File,
    attemptId?: number,
    options?: { base_revision?: number; client_seq?: number; client_session_id?: string },
  ): Promise<QuestionGradeResult> {
    const formData = new FormData();
    formData.append("file", file);
    if (attemptId) formData.append("attempt_id", String(attemptId));
    if (typeof options?.base_revision === "number") {
      formData.append("base_revision", String(options.base_revision));
    }
    if (typeof options?.client_seq === "number") {
      formData.append("client_seq", String(options.client_seq));
    }
    if (options?.client_session_id) {
      formData.append("client_session_id", options.client_session_id);
    }
    const res = await api.client.post<QuestionGradeResult>(
      "/it/exam/questions/" + questionId + "/upload-grade",
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: EXAM_GRADING_TIMEOUT_MS,
      },
    );
    return res.data;
  },

  async submitAttempt(
    attemptId: number,
    payload: {
      duration_seconds: number;
      answers: Record<string, ExamAnswerValue>;
      base_revision?: number;
      client_seq?: number;
      client_session_id?: string;
    },
  ): Promise<SubmitAttemptResponse> {
    const res = await api.client.post<SubmitAttemptResponse>(
      "/it/exam/attempts/" + attemptId + "/submit",
      payload,
      { timeout: EXAM_GRADING_TIMEOUT_MS },
    );
    return res.data;
  },

  async getMyRecords(options?: { silent?: boolean }): Promise<StudentRecordsResponse> {
    const res = await api.client.get<StudentRecordsResponse>(
      "/it/exam/my-records",
      {
        silent: options?.silent ?? true,
      } as import("axios").AxiosRequestConfig & { silent?: boolean },
    );
    return res.data;
  },

  async resolveWrongBookItem(questionId: number): Promise<{ resolved: boolean; question_id: number }> {
    const res = await api.client.delete<{ resolved: boolean; question_id: number }>(
      "/it/exam/wrong-book/" + questionId,
    );
    return res.data;
  },

  async getAdminConfig(): Promise<AdminExamConfigResponse> {
    const res = await api.client.get<AdminExamConfigResponse>("/admin/it/exam/config");
    return res.data;
  },

  async updateAdminConfig(payload: {
    agent_id: number | null;
    enable_ai_grading: boolean;
  }): Promise<AdminExamConfigResponse> {
    const res = await api.client.put<AdminExamConfigResponse>("/admin/it/exam/config", payload);
    return res.data;
  },

  async resyncSeed(): Promise<{
    seeded: boolean;
    added_questions?: number;
    updated_questions?: number;
    total_questions?: number;
  }> {
    const res = await api.client.post("/admin/it/exam/resync-seed");
    return res.data;
  },

  async listAdminQuestions(params: {
    section_type?: string;
    question_type?: string;
    knowledge_tag?: string;
    search?: string;
    page?: number;
    size?: number;
  }): Promise<{ total: number; page: number; size: number; items: ExamAdminQuestion[] }> {
    const res = await api.client.get("/admin/it/exam/questions", { params });
    return res.data;
  },

  async createAdminQuestion(
    payload: AdminQuestionUpsertPayload,
  ): Promise<{ deduplicated: boolean; item: ExamAdminQuestion }> {
    const res = await api.client.post("/admin/it/exam/questions", payload);
    return res.data;
  },

  async updateAdminQuestion(
    questionId: number,
    payload: AdminQuestionUpsertPayload,
  ): Promise<{ deduplicated: boolean; item: ExamAdminQuestion }> {
    const res = await api.client.put("/admin/it/exam/questions/" + questionId, payload);
    return res.data;
  },

  async deleteAdminQuestion(questionId: number): Promise<{ deleted: boolean; id: number }> {
    const res = await api.client.delete("/admin/it/exam/questions/" + questionId);
    return res.data;
  },

  async acceptWhitelistAnswer(
    questionId: number,
    payload: { answer_text: string; blank_index?: number; sub_number?: number },
  ): Promise<{ updated: boolean; item: ExamAdminQuestion }> {
    const res = await api.client.post("/admin/it/exam/questions/" + questionId + "/accept-answer", payload);
    return res.data;
  },

  async listAdminKnowledgePoints(): Promise<{ items: KnowledgePointItem[] }> {
    const res = await api.client.get<{ items: KnowledgePointItem[] }>("/admin/it/exam/knowledge-points");
    return res.data;
  },

  async updateKnowledgePoint(
    kpId: number,
    payload: Partial<Pick<KnowledgePointItem, "module_name" | "title" | "category" | "summary_md" | "sort_order">>,
  ): Promise<KnowledgePointItem> {
    const res = await api.client.put<KnowledgePointItem>("/admin/it/exam/knowledge-points/" + kpId, payload);
    return res.data;
  },

  async getAdminAnalytics(params?: {
    class_name?: string;
    study_year?: string;
    mode?: string;
    page?: number;
    page_size?: number;
  }): Promise<AdminAnalyticsResponse> {
    const res = await api.client.get<AdminAnalyticsResponse>("/admin/it/exam/analytics", { params });
    return res.data;
  },

  async exportAdminAnalyticsExcel(params?: {
    class_name?: string;
    study_year?: string;
    mode?: string;
  }): Promise<void> {
    const res = await api.client.get<Blob>("/admin/it/exam/analytics/export", {
      params,
      responseType: "blob",
      timeout: EXAM_PAYLOAD_TIMEOUT_MS,
    });
    const yearLabel = params?.study_year === "__UNSET__" ? "未设学年" : params?.study_year;
    const scope = [yearLabel, params?.class_name].filter(Boolean).join("_") || "全校";
    triggerBlobDownload(res.data, "信息技术会考成绩单_" + scope + ".xlsx");
  },

  async getAdminAttemptDetail(attemptId: number): Promise<AttemptDetailResponse> {
    const res = await api.client.get<AttemptDetailResponse>("/admin/it/exam/attempts/" + attemptId, {
      timeout: EXAM_PAYLOAD_TIMEOUT_MS,
    });
    return res.data;
  },
};