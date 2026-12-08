/**
 * Services 统一导出文件
 * 将所有服务模块通过路径别名统一导出，便于统一导入和管理
 */

// 核心 API 服务
export { api, authApi, healthApi, getStoredAccessToken } from "./api";
export type { ApiResponse, ValidationErrorResponse } from "./api";

// 配置服务
export { config } from "./config";
export type { AppConfig, FeatureFlags } from "./config";

// 文章相关服务 (wz 模块)
export { articleApi } from "./wz/articles";
export { categoryApi } from "./wz/categories";
export { markdownStylesApi } from "./wz/markdownStyles";
export type { MarkdownStyleListItem, MarkdownStyleResponse } from "./wz/markdownStyles";
export type {
  Article,
  ArticleWithRelations,
  ArticleListResponse,
  ArticleFilterParams,
  MarkdownStyle,
  Category,
  CategoryResponse,
  CategoryWithUsage,
  CategoryListResponse,
  CategoryFilterParams,
} from "./wz";

// 用户管理服务
export { userApi } from "./users";
export type {
  User,
  UserCreateRequest,
  UserUpdateRequest,
  UserListResponse,
  BatchDeleteRequest,
  BatchDeleteResponse,
} from "./users";

// XBK（校本课）模块服务
export { xbkPublicConfigApi, xbkDataApi } from "./xbk";
export type {
  XbkPublicConfig,
  XbkPublicMode,
  XbkScope,
  XbkStudentStatus,
  XbkExportType,
  XbkExportScope,
  XbkListResponse,
  XbkStudentRow,
  XbkCourseRow,
  XbkSelectionRow,
  XbkCourseResultRow,
  XbkCourseSelectionWorkbookChangedAction,
  XbkCourseSelectionWorkbookChangedRow,
  XbkCourseSelectionWorkbookConfirmParams,
  XbkCourseSelectionWorkbookConfirmResponse,
  XbkCourseSelectionWorkbookConfirmStatus,
  XbkCourseSelectionWorkbookPreviewParams,
  XbkCourseSelectionWorkbookPreviewResponse,
  XbkMeta,
  XbkImportPreview,
  XbkImportResult,
  XbkSummary,
  XbkCourseStatItem,
  XbkClassStatItem,
  XbkCapacityMatrixResponse,
  XbkPublicLookupRequest,
  XbkPublicLookupResponse,
  XbkBatchSelectionRequest,
  XbkBatchSelectionResponse,
  XbkBatchTransferRequest,
  XbkBatchTransferResponse,
  XbkPeriodCloneRequest,
  XbkPeriodCloneResponse,
} from "./xbk";

export { systemMetricsApi } from "./system/typstMetrics";
export type { TypstMetricsResponse } from "./system/typstMetrics";

export { privacyApi } from "./privacy";
export type { ConsentState, ConsentType } from "./privacy";

// Informatics（信息学）模块服务
export { typstNotesApi } from "./informatics";
export {
  clearUncompiledPdfCache,
  isCanceledTypstRequest,
  publicTypstNotesApi,
} from "./informatics";
export { typstCategoriesApi, typstStylesApi } from "./informatics";
export { githubSyncApi } from "./informatics";
export type {
  GithubSyncRun,
  GithubSyncSettings,
  GithubSyncTarget,
  GithubSyncTaskStatus,
  TypstAssetListItem,
  TypstNote,
  TypstNoteListItem,
  PublicTypstNote,
  PublicTypstNoteListItem,
  TypstPdfError,
  TypstCategoryListItem,
  TypstStyleListItem,
  TypstStyleResponse,
} from "./informatics";

// ML 学习书相关服务
export { mlBookAdminApi, mlBookPublicApi } from "./ml";
export type {
  MLBookMetadata,
  MLBookChapter,
  MLBookResponse,
  MLChapterResponse,
  ExperimentData,
  GlossaryItem,
  ReferenceItem,
  QuizItem,
  ReorderItem,
} from "./ml";

/**
 * 使用示例：
 *
 * 1. 导入所有需要的服务：
 *    import { api, config, articleApi, userApi } from "@services";
 *
 * 2. 按需导入类型：
 *    import type { Article, ApiResponse, User } from "@services";
 *
 * 3. 导入单个服务：
 *    import { articleApi } from "@services";
 *
 * 优势：
 * - 统一管理所有服务导入
 * - 减少相对路径依赖
 * - 便于重构和维护
 * - 支持 TypeScript 路径别名
 */
