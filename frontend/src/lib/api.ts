import type {
  RegisterRequest,
  RegisterResponse,
  LoginRequest,
  LoginResponse,
  ApiSuccessResponse,
  ApiErrorResponse,
} from "../types/auth";
import {
  clearSession,
  getStoredRefreshToken,
  getStoredToken,
  saveSession,
} from "./auth/session";
import type {
  ChapterOption,
  CourseOption,
  LessonOption,
  QuestionHistoryItem,
  QuestionPayload,
} from "../types/question";
import type {
  QuizItem,
  QuizData,
  QuizQuestionItem,
  QuizAttempt,
  QuizAttemptQuestion,
  QuizResultResponse,
  QuizAttemptReview,
  QuizSubmitResult,
  QuizSubmissionPayload,
  QuizStatus,
} from "../types/quiz";
import { vietnameseErrorMessage } from "./ui-labels";
import type {
  CursorPage,
  DiscussionComment,
  DiscussionPostDetail,
  DiscussionPostFilters,
  DiscussionPostListItem,
  DiscussionHelpfulState,
  DiscussionHelpfulSummary,
  CreateDiscussionPostInput,
  UpdateDiscussionPostInput,
} from "../types/discussion";
import type {
  TutorContextRequest,
  TutorContextResponse,
} from "../types/context-tutor";
import type { CourseRequest, CourseRequestComment, CourseRequestPage, CourseRequestStatus } from "../types/course-request";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === "production" ? "" : "http://localhost:3001")
).replace(/\/+$/, "");

export const courseRequestApi = {
  list: (filters: { page?: number; search?: string; sort?: 'top' | 'newest'; status?: CourseRequestStatus | 'all' } = {}) => {
    const params = new URLSearchParams();
    if (filters.page) params.set('page', String(filters.page));
    if (filters.search) params.set('search', filters.search);
    if (filters.sort) params.set('sort', filters.sort);
    if (filters.status) params.set('status', filters.status);
    return request<CourseRequestPage<CourseRequest>>(`/api/v1/course-requests?${params}`);
  },
  detail: (id: string) => request<CourseRequest>(`/api/v1/course-requests/${id}`),
  create: (payload: { title: string; description: string }) => request<CourseRequest>('/api/v1/course-requests', { method: 'POST', body: JSON.stringify(payload) }),
  vote: (id: string, active: boolean) => request<{ vote_count: number; voted: boolean }>(`/api/v1/course-requests/${id}/vote`, { method: active ? 'PUT' : 'DELETE' }),
  comments: (id: string, page = 1) => request<CourseRequestPage<CourseRequestComment>>(`/api/v1/course-requests/${id}/comments?page=${page}`),
  comment: (id: string, content: string) => request<CourseRequestComment>(`/api/v1/course-requests/${id}/comments`, { method: 'POST', body: JSON.stringify({ content }) }),
  setStatus: (id: string, status: CourseRequestStatus) => request<CourseRequest>(`/api/v1/course-requests/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  setCommentStatus: (id: string, status: 'visible' | 'hidden') => request<CourseRequestComment>(`/api/v1/course-requests/comments/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
};
let refreshInFlight: Promise<void> | null = null;

function refreshAccessToken(): Promise<void> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshToken = getStoredRefreshToken();
    if (!refreshToken) throw new Error("No refresh token");
    const response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!response.ok) throw new Error("Session refresh failed");
    const result = (await response.json()) as ApiSuccessResponse<LoginResponse>;
    if (!result?.data?.access_token || !result.data.user)
      throw new Error("Invalid session refresh response");
    saveSession({
      accessToken: result.data.access_token,
      refreshToken: result.data.refresh_token,
      user: result.data.user,
    });
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export class ApiClientError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = "INTERNAL_ERROR", status = 500) {
    super(vietnameseErrorMessage(message));
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
  }
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  retried = false,
): Promise<T> {
  const url = `${API_BASE_URL}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData
      ? {}
      : { "Content-Type": "application/json" }),
    ...(options.headers as Record<string, string>),
  };

  // Tự động gắn Bearer Token nếu có và chưa được chỉ định tường minh
  const token = getStoredToken();
  if (token && !headers["Authorization"] && !headers["authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
    });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : "Network error";
    throw new ApiClientError(
      `Không thể kết nối tới máy chủ (${errorMsg}). Vui lòng kiểm tra kết nối mạng.`,
      "NETWORK_ERROR",
      0,
    );
  }

  let responseBody: unknown = null;
  try {
    responseBody = await response.json();
  } catch {
    // Empty or non-JSON response body.
  }

  if (!response.ok) {
    let errorDetail: { code?: string; message?: string } = {};
    const errorJson = responseBody as ApiErrorResponse | null;
    if (errorJson?.error) {
      errorDetail = errorJson.error;
    }

    const code = errorDetail.code || `HTTP_${response.status}`;
    const message =
      errorDetail.message || response.statusText || "Yêu cầu thất bại";

    if (response.status === 401 && typeof window !== "undefined") {
      if (
        !retried &&
        code !== "ACCOUNT_DISABLED" &&
        code !== "SESSION_REVOKED" &&
        token &&
        getStoredRefreshToken() &&
        endpoint !== "/api/v1/auth/login"
      ) {
        try {
          if (getStoredToken() === token) await refreshAccessToken();
          return request<T>(endpoint, options, true);
        } catch {
          // The refresh token is invalid or the refresh endpoint is unavailable.
        }
      }
      clearSession();
    }

    throw new ApiClientError(message, code, response.status);
  }

  const json = responseBody as ApiSuccessResponse<T>;
  if (!json || !("data" in json)) {
    throw new ApiClientError(
      "Backend returned an invalid response envelope.",
      "INVALID_RESPONSE",
      response.status,
    );
  }
  return json.data;
}

export type Material = {
  id: string;
  lesson_id: string;
  title: string;
  file_type: "PDF" | "Image" | "Code Sample";
  file_size: number | null;
  created_at: string;
  lesson_title?: string;
  course_id?: string;
  course_title?: string;
};

export const materialApi = {
  list: () => request<Material[]>("/api/v1/courses/materials"),
  byLesson: (lessonId: string) =>
    request<Material[]>(
      `/api/v1/courses/lessons/${encodeURIComponent(lessonId)}/materials`,
    ),
  upload: (lessonId: string, file: File, title?: string) => {
    const body = new FormData();
    body.append("file", file);
    if (title) body.append("title", title);
    return request<Material>(
      `/api/v1/courses/lessons/${encodeURIComponent(lessonId)}/materials`,
      { method: "POST", body },
    );
  },
  rename: (id: string, title: string) =>
    request<Material>(`/api/v1/courses/materials/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  remove: (id: string) =>
    request<{ id: string }>(
      `/api/v1/courses/materials/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    ),
  access: (id: string, download = false) =>
    request<{ url: string }>(
      `/api/v1/courses/materials/${encodeURIComponent(id)}/access?download=${download}`,
    ),
  learnerByLesson: (lessonId: string) =>
    request<Material[]>(
      `/api/v1/learner/courses/lessons/${encodeURIComponent(lessonId)}/materials`,
    ),
  learnerAccess: (id: string, download = false) =>
    request<{ url: string }>(
      `/api/v1/learner/courses/materials/${encodeURIComponent(id)}/access?download=${download}`,
    ),
};

export const authApi = {
  register: (payload: RegisterRequest): Promise<RegisterResponse> => {
    return request<RegisterResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  login: (payload: LoginRequest): Promise<LoginResponse> => {
    return request<LoginResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  logout: (): Promise<{ message: string }> => {
    return request<{ message: string }>("/api/v1/auth/logout", {
      method: "POST",
    });
  },
};

export const aiTutorApi = {
  history: () =>
    request<{
      conversations: Array<{
        id: string;
        title: string;
        preview: string;
        created_at: string;
      }>;
      messages: Array<{
        id: string;
        conversation_id: string;
        sender_role: "user" | "assistant" | "system";
        message_content: string;
        created_at: string;
      }>;
    }>("/api/v1/ai/tutor/history"),
  send: (payload: { conversationId?: string; message: string }) =>
    request<{
      conversationId: string;
      message: {
        id: string;
        conversation_id: string;
        sender_role: "assistant";
        message_content: string;
        created_at: string;
      };
    }>("/api/v1/ai/tutor/message", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  sendContext: (payload: TutorContextRequest) =>
    request<TutorContextResponse>("/api/v1/ai/tutor/context-message", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  historyPaged: (page = 1, pageSize = 10) =>
    request<
      import("../types/pagination").PageResponse<
        import("../types/ai-tutor-pagination").TutorHistoryConversation
      >
    >(`/api/v1/ai/tutor/history/paged?page=${page}&page_size=${pageSize}`),

  messagesPaged: (conversationId: string, before?: string, pageSize = 20) =>
    request<{
      items: import("../types/ai-tutor-pagination").TutorHistoryMessage[];
      next_cursor: string | null;
    }>(
      `/api/v1/ai/tutor/conversations/${encodeURIComponent(
        conversationId,
      )}/messages?page_size=${pageSize}${before ? `&before=${encodeURIComponent(before)}` : ""}`,
    ),
};

export const discussionApi = {
  createReport: (payload: {
    target_type: "post" | "comment";
    target_id: string;
    reason: string;
  }) =>
    request<{ id: string; status: "pending"; created_at: string }>(
      "/api/v1/discussion/reports",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
  createPost: (payload: CreateDiscussionPostInput) =>
    request<{ id: string }>("/api/v1/discussion/posts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updatePost: (postId: string, payload: UpdateDiscussionPostInput) =>
    request<
      Pick<
        DiscussionPostDetail,
        "title" | "content" | "resource_url" | "updated_at"
      >
    >(`/api/v1/discussion/posts/${encodeURIComponent(postId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  removePost: (postId: string) =>
    request<{ id: string; deleted: true; deleted_at: string }>(
      `/api/v1/discussion/posts/${encodeURIComponent(postId)}`,
      { method: "DELETE" },
    ),
  listPosts: (filters: DiscussionPostFilters) => {
    const params = new URLSearchParams();
    if (filters.scope) params.set("scope", filters.scope);
    if (filters.course_id) params.set("course_id", filters.course_id);
    if (filters.chapter_id) params.set("chapter_id", filters.chapter_id);
    if (filters.lesson_id) params.set("lesson_id", filters.lesson_id);
    if (filters.post_type) params.set("post_type", filters.post_type);
    if (filters.search) params.set("search", filters.search);
    if (filters.limit) params.set("limit", String(filters.limit));
    if (filters.cursor) params.set("cursor", filters.cursor);
    return request<CursorPage<DiscussionPostListItem>>(
      `/api/v1/discussion/posts?${params.toString()}`,
    );
  },
  getPost: (postId: string) =>
    request<DiscussionPostDetail>(
      `/api/v1/discussion/posts/${encodeURIComponent(postId)}`,
    ),
  listComments: (postId: string, cursor?: string, limit = 30) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    return request<CursorPage<DiscussionComment>>(
      `/api/v1/discussion/posts/${encodeURIComponent(postId)}/comments?${params.toString()}`,
    );
  },
  createComment: (postId: string, content: string) =>
    request<DiscussionComment>(
      `/api/v1/discussion/posts/${encodeURIComponent(postId)}/comments`,
      { method: "POST", body: JSON.stringify({ content }) },
    ),
  updateComment: (commentId: string, content: string) =>
    request<DiscussionComment>(
      `/api/v1/discussion/comments/${encodeURIComponent(commentId)}`,
      { method: "PATCH", body: JSON.stringify({ content }) },
    ),
  removeComment: (commentId: string) =>
    request<{ id: string; deleted: true; deleted_at: string }>(
      `/api/v1/discussion/comments/${encodeURIComponent(commentId)}`,
      { method: "DELETE" },
    ),

  helpfulSummary: (payload: { post_ids?: string[]; comment_ids?: string[] }) =>
    request<DiscussionHelpfulSummary>("/api/v1/discussion/helpful/summary", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  markPostHelpful: (postId: string) =>
    request<DiscussionHelpfulState>(
      `/api/v1/discussion/posts/${encodeURIComponent(postId)}/helpful`,
      { method: "PUT" },
    ),

  unmarkPostHelpful: (postId: string) =>
    request<DiscussionHelpfulState>(
      `/api/v1/discussion/posts/${encodeURIComponent(postId)}/helpful`,
      { method: "DELETE" },
    ),

  markCommentHelpful: (commentId: string) =>
    request<DiscussionHelpfulState>(
      `/api/v1/discussion/comments/${encodeURIComponent(commentId)}/helpful`,
      { method: "PUT" },
    ),

  unmarkCommentHelpful: (commentId: string) =>
    request<DiscussionHelpfulState>(
      `/api/v1/discussion/comments/${encodeURIComponent(commentId)}/helpful`,
      { method: "DELETE" },
    ),
};

export const adminDiscussionReportsApi = {
  restore: (id: string, reason: string) =>
    request<unknown>(
      `/api/v1/admin/discussion/reports/${encodeURIComponent(id)}/restore`,
      {
        method: "PATCH",
        body: JSON.stringify({ reason }),
      },
    ),
  list: (
    status: import("../types/admin-discussion-report").ReportFilter,
    offset = 0,
    limit = 20,
    targetType: import("../types/admin-discussion-report").ReportTargetFilter = "all",
  ) => {
    const params = new URLSearchParams({
      status,
      offset: String(offset),
      limit: String(limit),
      target_type: targetType,
    });
    return request<
      import("../types/admin-discussion-report").AdminDiscussionReportPage
    >(`/api/v1/admin/discussion/reports?${params.toString()}`);
  },
  resolve: (
    id: string,
    decision: import("../types/admin-discussion-report").ReportDecision,
    reason: string,
  ) =>
    request<unknown>(
      `/api/v1/admin/discussion/reports/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ decision, reason }),
      },
    ),
};

export const discussionNotificationsApi = {
  list: (offset = 0) =>
    request<
      import("../types/discussion-notification").DiscussionNotificationPage
    >(`/api/v1/discussion/notifications?offset=${offset}`),
  read: (id: string) =>
    request<{ id: string; read_at: string }>(
      `/api/v1/discussion/notifications/${encodeURIComponent(id)}/read`,
      { method: "PATCH" },
    ),
};

export const adminAccountsApi = {
  list: (filters: {
    search: string;
    role: string;
    status: string;
    offset: number;
  }) => {
    const params = new URLSearchParams({
      search: filters.search,
      role: filters.role,
      status: filters.status,
      offset: String(filters.offset),
      limit: "20",
    });
    return request<import("../types/admin-account").AdminAccountPage>(
      `/api/v1/admin/accounts?${params}`,
    );
  },
  detail: (id: string) =>
    request<import("../types/admin-account").AdminAccount>(
      `/api/v1/admin/accounts/${encodeURIComponent(id)}`,
    ),
  create: (
    input: import("../types/admin-account").AccountInput & { password: string },
  ) =>
    request<{ id: string }>("/api/v1/admin/accounts", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  update: (id: string, input: import("../types/admin-account").AccountInput) =>
    request<{ id: string }>(
      `/api/v1/admin/accounts/${encodeURIComponent(id)}`,
      { method: "PATCH", body: JSON.stringify(input) },
    ),
  status: (
    id: string,
    status: import("../types/admin-account").AccountStatus,
  ) =>
    request<{ id: string }>(
      `/api/v1/admin/accounts/${encodeURIComponent(id)}/status`,
      { method: "PATCH", body: JSON.stringify({ status }) },
    ),
};

export const aiManagerApi = {
  generateLesson: (payload: {
    course_id: string;
    chapter_id: string;
    title: string;
    topic: string;
    level: "basic" | "intermediate" | "advanced";
    content_type: "lesson" | "exercise" | "checklist";
    word_count: number;
    instructions?: string;
  }) =>
    request<{
      title: string;
      content: string;
      code_example: string;
      estimated_duration_minutes: number;
      model: string;
    }>("/api/v1/ai/content/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export type LessonValidationIssue = {
  code: string;
  field:
    | "title"
    | "content"
    | "code_example"
    | "estimated_duration_minutes"
    | "chapter";
  message: string;
};

export type LessonValidationResult = {
  id: string;
  valid: boolean;
  lesson_version: number;
  status?: "passed" | "failed";
  errors: LessonValidationIssue[];
  warnings: LessonValidationIssue[];
  validator_version?: string;
  created_at: string;
};

export const catalogApi = {
  page: <T>(
    kind: "courses" | "lessons" | "questions" | "quizzes" | "code" | "review",
    filters: Record<string, string | number | undefined> = {},
  ) => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== "") params.set(key, String(value));
    });
    return request<import("../types/pagination").PageResponse<T>>(
      `/api/v1/catalog/${kind}?${params}`,
    );
  },
};

export const courseApi = {
  runLessonCode: (slug: string, lessonId: string, code: string, stdin = "") =>
    request<import("../types/code-exercise").CodeRunResponse>(
      `/api/v1/learner/courses/${encodeURIComponent(slug)}/lessons/${encodeURIComponent(lessonId)}/run`,
      { method: "POST", body: JSON.stringify({ code, stdin }) },
    ),
  list: (): Promise<import("../types/learning-content").Course[]> => {
    return request("/api/v1/courses");
  },
  detail: (slug: string) => {
    return request<import("../types/learning-content").CourseDetail>(
      `/api/v1/courses/${encodeURIComponent(slug)}`,
    );
  },
  lesson: (
    lessonId: string,
  ): Promise<{
    id: string;
    chapter_id: string;
    title: string;
    content: string | null;
    code_example: string | null;
    estimated_duration_minutes: number;
    order_index: number;
    status: string;
    version: number;
    created_by: string | null;
    submitted_by: string | null;
    submitted_at: string | null;
    reviewed_by: string | null;
    reviewed_at: string | null;
    is_ai_generated: boolean;
    chapter: { id: string; title: string };
    course: { id: string; title: string; slug: string; programming_language?: "csharp" | "javascript" | "java" | "python" };
    exercises: Array<{
      id: string;
      content: string;
      type: string;
      difficulty: string;
      status: string;
    }>;
  }> => {
    return request(`/api/v1/courses/lessons/${encodeURIComponent(lessonId)}`);
  },
  updateLesson: (
    lessonId: string,
    payload: {
      version: number;
      title?: string;
      estimated_duration_minutes?: number;
      content?: string;
      code_example?: string;
    },
  ) =>
    request<{ version: number; status: string }>(
      `/api/v1/courses/lessons/${encodeURIComponent(lessonId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    ),
  reviewQueue: () =>
    request<
      Array<{
        id: string;
        title: string;
        status: string;
        version: number;
        is_ai_generated: boolean;
        created_by: string | null;
        updated_at: string;
        chapters: { title: string; courses: { title: string; status: string } };
      }>
    >("/api/v1/courses/lessons/review-queue"),
  reviewTree: () =>
    request<
      Array<{
        id: string;
        title: string;
        slug: string;
        status: string;
        chapters: Array<{
          id: string;
          course_id: string;
          title: string;
          status: string;
          order_index: number;
          lessons: Array<{
            id: string;
            chapter_id: string;
            title: string;
            status: string;
            version: number;
            is_ai_generated: boolean;
            order_index: number;
            validation: {
              lesson_version: number;
              status: "passed" | "failed";
              errors: LessonValidationIssue[];
              warnings: LessonValidationIssue[];
              created_at: string;
            } | null;
          }>;
        }>;
      }>
    >("/api/v1/courses/review-tree"),
  reviewChapterAction: (
    chapterId: string,
    action: "approve" | "publish" | "unpublish",
  ) =>
    request<{ id: string; status: string }>(
      `/api/v1/courses/chapters/${encodeURIComponent(chapterId)}/review-action`,
      {
        method: "POST",
        body: JSON.stringify({ action }),
      },
    ),
  reviewCourseAction: (
    courseId: string,
    action: "approve" | "publish" | "unpublish",
  ) =>
    request<{ id: string; status: string }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/review-action`,
      {
        method: "POST",
        body: JSON.stringify({ action }),
      },
    ),
  reviewHistory: (lessonId: string) =>
    request<
      Array<{
        id: string;
        version: number;
        action: string;
        from_status: string | null;
        to_status: string;
        actor_id: string | null;
        actor_email: string;
        reason: string | null;
        snapshot: {
          title?: string;
          content?: string | null;
          code_example?: string | null;
          estimated_duration_minutes?: number;
          errors?: LessonValidationIssue[];
          warnings?: LessonValidationIssue[];
          restored_from_version?: number;
        };
        created_at: string;
      }>
    >(`/api/v1/courses/lessons/${encodeURIComponent(lessonId)}/review-history`),
  validateLesson: (lessonId: string, version: number) =>
    request<LessonValidationResult>(
      `/api/v1/courses/lessons/${encodeURIComponent(lessonId)}/validate`,
      { method: "POST", body: JSON.stringify({ version }) },
    ),
  latestLessonValidation: (lessonId: string) =>
    request<LessonValidationResult | null>(
      `/api/v1/courses/lessons/${encodeURIComponent(lessonId)}/validations/latest`,
    ),
  reviewAction: (
    lessonId: string,
    payload: {
      action: "approve" | "publish" | "unpublish" | "request_changes";
      version: number;
      reason?: string;
    },
  ) =>
    request<{ version: number; status: string }>(
      `/api/v1/courses/lessons/${encodeURIComponent(lessonId)}/review-action`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
  restoreLessonVersion: (
    lessonId: string,
    sourceVersion: number,
    currentVersion: number,
  ) =>
    request<{ version: number; status: string }>(
      `/api/v1/courses/lessons/${encodeURIComponent(lessonId)}/versions/${sourceVersion}/restore`,
      {
        method: "POST",
        body: JSON.stringify({ current_version: currentVersion }),
      },
    ),
  removeLesson: (lessonId: string) =>
    request<{ id: string; message: string }>(
      `/api/v1/courses/lessons/${encodeURIComponent(lessonId)}`,
      { method: "DELETE" },
    ),
  learnerLessons: (
    slug: string,
  ): Promise<{
    course: { id: string; title: string; slug: string; programming_language?: "csharp" | "javascript" | "java" | "python" };
    chapters: Array<{
      id: string;
      title: string;
      status: string;
      lessons: Array<{
        id: string;
        title: string;
        duration: number;
        status: string;
        content: string | null;
        codeExample: string | null;
      }>;
    }>;
  }> => {
    return request(
      `/api/v1/learner/courses/${encodeURIComponent(slug)}/lessons`,
    );
  },
  learnerList: (): Promise<import("../types/learning-content").Course[]> =>
    request("/api/v1/learner/courses"),
  chapters: (
    courseId: string,
  ): Promise<import("../types/learning-content").Chapter[]> => {
    return request(`/api/v1/courses/${encodeURIComponent(courseId)}/chapters`);
  },
  createLesson: (
    courseId: string,
    chapterId: string,
    payload: {
      title: string;
      estimated_duration_minutes?: number;
      content?: string;
      code_example?: string;
      is_ai_generated?: boolean;
    },
  ) => {
    return request<import("../types/learning-content").Lesson>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/chapters/${encodeURIComponent(chapterId)}/lessons`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  },
  createChapter: (
    courseId: string,
    payload: { title: string; description?: string },
  ) => {
    return request<{
      id: string;
      title: string;
      description: string | null;
      order_index: number;
      status: string;
      course_id: string;
    }>(`/api/v1/courses/${encodeURIComponent(courseId)}/chapters`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  updateChapter: (
    courseId: string,
    chapterId: string,
    payload: { title: string; description?: string },
  ) => {
    return request<{
      id: string;
      title: string;
      description: string | null;
      order_index: number;
      status: string;
      course_id: string;
    }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/chapters/${encodeURIComponent(chapterId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    );
  },
  removeChapter: (courseId: string, chapterId: string) => {
    return request<{ id: string; message: string }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/chapters/${encodeURIComponent(chapterId)}`,
      { method: "DELETE" },
    );
  },
  reorderChapters: (courseId: string, chapterIds: string[]) => {
    return request<{ message: string }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/chapters/reorder`,
      {
        method: "PATCH",
        body: JSON.stringify({ chapter_ids: chapterIds }),
      },
    );
  },
  reorderLessons: (
    courseId: string,
    chapterId: string,
    lessonIds: string[],
  ) => {
    return request<{ message: string }>(
      `/api/v1/courses/${encodeURIComponent(courseId)}/chapters/${encodeURIComponent(chapterId)}/lessons/reorder`,
      {
        method: "PATCH",
        body: JSON.stringify({ chapter_ids: lessonIds }),
      },
    );
  },
  create: (payload: {
    programming_language?: "csharp" | "javascript" | "java" | "python";
    title: string;
    slug: string;
    description?: string;
    level: "Beginner" | "Intermediate" | "Advanced";
    thumbnail_url?: string;
  }) => {
    return request<{
      id: string;
      title: string;
      slug: string;
      status: string;
    }>("/api/v1/courses", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  update: (
    id: string,
    payload: {
      title: string;
      slug: string;
      description?: string;
      level: "Beginner" | "Intermediate" | "Advanced";
    },
  ): Promise<import("../types/learning-content").Course> =>
    request("/api/v1/courses/" + encodeURIComponent(id), {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  remove: (id: string) =>
    request<{ id: string; message: string }>(
      "/api/v1/courses/" + encodeURIComponent(id),
      { method: "DELETE" },
    ),
};

export const QUESTION_REVIEW_COUNT_CHANGED_EVENT =
  "question-review-count-changed";

function notifyQuestionReviewCountChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(QUESTION_REVIEW_COUNT_CHANGED_EVENT));
  }
}

async function questionMutation<T>(requestPromise: Promise<T>): Promise<T> {
  const result = await requestPromise;
  notifyQuestionReviewCountChanged();
  return result;
}

type QuestionSoftDeleteResult = {
  id: string;
  version: number;
  status: import("../types/question").QuestionStatus;
  deleted_at: string | null;
};

export const questionApi = {
  pendingReviewCount: () =>
    request<{ count: number }>("/api/v1/questions/review-count"),
  list: (
    filters: {
      search?: string;
      course_id?: string;
      chapter_id?: string;
      lesson_id?: string;
      question_type?: import("../types/question").QuestionType;
      difficulty?: import("../types/question").DifficultyLevel;
      status?: import("../types/question").QuestionStatus;
      is_ai_generated?: boolean;
      is_deleted?: boolean;
    } = {},
  ): Promise<import("../types/question").QuestionItem[]> => {
    const params = new URLSearchParams();
    if (filters.search) params.set("search", filters.search);
    if (filters.course_id) params.set("course_id", filters.course_id);
    if (filters.chapter_id) params.set("chapter_id", filters.chapter_id);
    if (filters.lesson_id) params.set("lesson_id", filters.lesson_id);
    if (filters.question_type)
      params.set("question_type", filters.question_type);
    if (filters.difficulty) params.set("difficulty", filters.difficulty);
    if (filters.status) params.set("status", filters.status);
    if (filters.is_ai_generated !== undefined)
      params.set("is_ai_generated", String(filters.is_ai_generated));
    if (filters.is_deleted !== undefined)
      params.set("is_deleted", String(filters.is_deleted));
    const query = params.toString();
    return request<import("../types/question").QuestionItem[]>(
      `/api/v1/questions${query ? `?${query}` : ""}`,
    );
  },

  listPaged: (
    filters: {
      search?: string;
      course_id?: string;
      chapter_id?: string;
      lesson_id?: string;
      question_type?: string;
      difficulty?: string;
      status?: string;
      is_ai_generated?: boolean;
      is_deleted?: boolean;
      page?: number;
      page_size?: number;
    } = {},
  ) => {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== null && value !== "") {
        params.set(key, String(value));
      }
    }

    return request<
      import("../types/pagination").PageResponse<
        import("../types/question").QuestionItem
      >
    >(`/api/v1/questions/paged?${params.toString()}`);
  },

  // The detail response includes nested relations not covered by QuestionItem.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getById: (id: string) => request<any>(`/api/v1/questions/${id}`),
  getHistory: (id: string) =>
    request<QuestionHistoryItem[]>(`/api/v1/questions/${id}/history`),
  listCourses: (): Promise<CourseOption[]> =>
    request<CourseOption[]>("/api/v1/questions/catalog/courses"),
  listChapters: (courseId: string): Promise<ChapterOption[]> =>
    request<Array<Omit<ChapterOption, "course_id"> & { course_id?: string }>>(
      `/api/v1/questions/catalog/courses/${encodeURIComponent(String(courseId))}/chapters`,
    ).then((chapters) =>
      // The course-scoped content endpoint omits the parent ID. Keep explicit
      // parent IDs when supplied so a mismatched chapter still fails validation.
      chapters.map((chapter) => ({
        ...chapter,
        course_id: chapter.course_id ?? String(courseId),
      })),
    ),
  listLessons: (courseId: string, chapterId: string): Promise<LessonOption[]> =>
    request<LessonOption[]>(
      `/api/v1/courses/${encodeURIComponent(String(courseId))}/chapters/${encodeURIComponent(String(chapterId))}/lessons`,
    ),
  generateAiQuestions: (
    payload: import("../types/question").GenerateAiQuestionsRequest,
  ) =>
    request<{
      questions: import("../types/question").AiGeneratedQuestion[];
      warnings: Array<{ code: string; message: string; client_id?: string }>;
      source: {
        scope?: "course" | "chapter" | "lesson";
        course_id?: string;
        chapter_id?: string;
        lesson_id?: string;
        title: string;
        lessons?: Array<{
          lesson_id: string;
          chapter_id: string;
          title: string;
          chapter_title: string;
        }>;
      };
    }>("/api/v1/ai/questions/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  saveAiDrafts: (payload: import("../types/question").SaveAiDraftRequest) =>
    questionMutation(
      request<{
        saved: Array<{ client_id: string; id: string; status: string }>;
      }>("/api/v1/questions/ai-drafts", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    ),
  create: (payload: QuestionPayload) =>
    questionMutation(
      request<{ id: string; status?: string; version?: number }>(
        "/api/v1/questions",
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
      ),
    ),
  update: (id: string, payload: QuestionPayload) =>
    questionMutation(
      request<{ id: string; status?: string; version?: number }>(
        `/api/v1/questions/${id}`,
        {
          method: "PUT",
          body: JSON.stringify(payload),
        },
      ),
    ),
  updateStatus: (
    id: string,
    status: import("../types/question").QuestionStatus,
    reason?: string,
    expected_version?: number,
  ) =>
    questionMutation(
      request<{ id: string; status: string; version: number }>(
        `/api/v1/questions/${id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status, reason, expected_version }),
        },
      ),
    ),
  revokeApproval: (id: string, reason: string, expected_version: number) =>
    questionMutation(
      request<{
        id: string;
        status: import("../types/question").QuestionStatus;
        version: number;
      }>(`/api/v1/questions/${encodeURIComponent(id)}/revoke-approval`, {
        method: "POST",
        body: JSON.stringify({ reason, expected_version }),
      }),
    ),
  /** Xóa mềm: câu hỏi chuyển sang mục "Đã xóa" cho mọi người, có thể khôi phục. */
  remove: (id: string) =>
    request<QuestionSoftDeleteResult>(
      `/api/v1/questions/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
      },
    ),
  delete: (id: string) =>
    request<QuestionSoftDeleteResult>(
      `/api/v1/questions/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
      },
    ),
  restore: (id: string) =>
    request<QuestionSoftDeleteResult>(
      `/api/v1/questions/${encodeURIComponent(id)}/restore`,
      {
        method: "PATCH",
      },
    ),
};

type ConfigureQuizQuestionsResponse = {
  quiz_id: string;
  total_questions: number;
  total_score: number;
};

export const quizApi = {
  list: (
    filters: {
      course_id?: string;
      status?: QuizStatus;
      page?: number;
    } = {},
  ): Promise<QuizItem[]> => {
    const params = new URLSearchParams();
    if (filters.course_id) params.set("course_id", filters.course_id);
    if (filters.status) params.set("status", filters.status);
    if (filters.page !== undefined) params.set("page", String(filters.page));
    const query = params.toString();
    return request<QuizItem[]>(`/api/v1/quizzes${query ? `?${query}` : ""}`);
  },
  getById: (id: string): Promise<QuizData> =>
    request<QuizData>(`/api/v1/quizzes/${encodeURIComponent(id)}`),
  create: (payload: Partial<QuizData>): Promise<QuizData> =>
    request<QuizData>("/api/v1/quizzes", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  update: (id: string, payload: Partial<QuizData>): Promise<QuizData> =>
    request<QuizData>(`/api/v1/quizzes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  publish: (id: string): Promise<QuizData> =>
    request<QuizData>(`/api/v1/quizzes/${encodeURIComponent(id)}/publish`, {
      method: "POST",
    }),
  archive: (id: string): Promise<QuizData> =>
    request<QuizData>(`/api/v1/quizzes/${encodeURIComponent(id)}/archive`, {
      method: "POST",
    }),
  delete: (id: string): Promise<{ id: string; message: string }> =>
    request<{ id: string; message: string }>(
      `/api/v1/quizzes/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
      },
    ),
  getQuestions: (quizId: string): Promise<QuizQuestionItem[]> =>
    request<QuizQuestionItem[]>(
      `/api/v1/quizzes/${encodeURIComponent(quizId)}/questions`,
    ),
  configureQuestions: (
    quizId: string,
    questions: Array<{ question_id: string; score_weight: number }>,
  ): Promise<ConfigureQuizQuestionsResponse> =>
    request<ConfigureQuizQuestionsResponse>(
      `/api/v1/quizzes/${encodeURIComponent(quizId)}/questions`,
      {
        method: "PUT",
        body: JSON.stringify({ questions }),
      },
    ),
  saveConfiguration: (
    quizId: string,
    settings: Partial<QuizData>,
    questions: Array<{ question_id: string; score_weight: number }>,
  ): Promise<QuizData> =>
    request<QuizData>(`/api/v1/quizzes/${encodeURIComponent(quizId)}/configuration`, {
      method: 'PUT',
      body: JSON.stringify({ settings, questions }),
    }),
  startAttempt: (
    quizId: string,
  ): Promise<QuizAttempt & { questions: QuizAttemptQuestion[] }> =>
    request<QuizAttempt & { questions: QuizAttemptQuestion[] }>(
      `/api/v1/quizzes/${encodeURIComponent(quizId)}/attempts`,
      {
        method: "POST",
      },
    ),
  submitAttempt: (payload: QuizSubmissionPayload) =>
    request<QuizSubmitResult>(
      `/api/v1/quiz-attempts/${encodeURIComponent(payload.attempt_id)}/submit`,
      {
        method: "POST",
        body: JSON.stringify({ answers: payload.answers }),
      },
    ),
  getAttemptReview: (attemptId: string): Promise<QuizAttemptReview> =>
    request<QuizAttemptReview>(
      `/api/v1/quiz-attempts/${encodeURIComponent(attemptId)}/review`,
    ),
  latestResult: (quizId: string): Promise<QuizResultResponse> =>
    request<QuizResultResponse>(
      `/api/v1/quiz-results/latest?quiz_id=${encodeURIComponent(quizId)}`,
    ),
};

export const practiceApi = {
  overview: (): Promise<import("../types/practice").PracticeOverview> =>
    request("/api/v1/practice/overview"),
  questions: (
    mode: "quick" | "weak" | "course",
    courseId?: string,
  ): Promise<{
    mode: string;
    questions: import("../types/practice").PracticeQuestion[];
  }> => {
    const params = new URLSearchParams({ mode });
    if (courseId) params.set("course_id", courseId);
    return request(`/api/v1/practice/questions?${params.toString()}`);
  },
  ai: (
    payload: import("../types/practice").GenerateAiPracticeRequest,
  ): Promise<import("../types/practice").GenerateAiPracticeResponse> =>
    request("/api/v1/practice/ai", {
      method: "POST",
      body: JSON.stringify({
        lesson_id: payload.lessonId,
        course_id: payload.courseId,
        chapter_id: payload.chapterId,
        count: payload.count ?? 5,
        difficulty: payload.difficulty ?? "mixed",
        prompt: payload.prompt,
      }),
    }),
  createAiSet: (
    payload: import("../types/practice").CreateAiPracticeSetRequest,
  ): Promise<import("../types/practice").CreatedAiPracticeSet> =>
    request("/api/v1/practice/ai-sets", {
      method: "POST",
      body: JSON.stringify({
        lesson_id: payload.lessonId,
        count: payload.count ?? 5,
        difficulty: payload.difficulty ?? "mixed",
        prompt: payload.prompt,
      }),
    }),
  aiSets: (
    chapterId: string,
  ): Promise<{ sets: import("../types/practice").AiPracticeSet[] }> =>
    request(
      `/api/v1/practice/ai-sets?chapter_id=${encodeURIComponent(chapterId)}`,
    ),
  aiSetsPaged: (chapterId: string, page: number, pageSize: number) =>
    request<
      import("../types/pagination").PageResponse<
        import("../types/practice").AiPracticeSet
      >
    >(
      `/api/v1/practice/ai-sets?chapter_id=${encodeURIComponent(chapterId)}&page=${page}&page_size=${pageSize}`,
    ),
  aiSetQuestions: (
    setId: string,
  ): Promise<import("../types/practice").AiPracticeSetQuestionsResponse> =>
    request(`/api/v1/practice/ai-sets/${encodeURIComponent(setId)}/questions`),
  retryAiSet: (
    setId: string,
  ): Promise<import("../types/practice").CreatedAiPracticeSet> =>
    request(`/api/v1/practice/ai-sets/${encodeURIComponent(setId)}/retry`, {
      method: "POST",
    }),
  createAttempt: (payload: {
    mode: "quick" | "weak" | "course" | "ai";
    course_id?: string;
    total_questions: number;
  }) =>
    request<{ id: string }>("/api/v1/practice/attempts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  completeAttempt: (attemptId: string) =>
    request<{ id: string; score: number; percentage: number }>(
      `/api/v1/practice/attempts/${encodeURIComponent(attemptId)}/complete`,
      {
        method: "POST",
      },
    ),
  check: (payload: {
    question_id: string;
    option_ids?: string[];
    answer_text?: string;
    attempt_id?: string;
  }) =>
    request<{ is_correct: boolean; explanation: string | null }>(
      "/api/v1/practice/check",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
};

export const codeExerciseApi = {
  list: (
    filters: import("../types/code-exercise").CodeExerciseFilters = {},
  ) => {
    const params = new URLSearchParams();
    if (filters.search) params.set("search", filters.search);
    if (filters.language) params.set("language", filters.language);
    if (filters.course_id) params.set("course_id", filters.course_id);
    if (filters.chapter_id) params.set("chapter_id", filters.chapter_id);
    if (filters.lesson_id) params.set("lesson_id", filters.lesson_id);
    if (filters.difficulty) params.set("difficulty", filters.difficulty);
    if (filters.progress_status)
      params.set("progress_status", filters.progress_status);
    if (filters.limit) params.set("limit", String(filters.limit));
    if (filters.cursor) params.set("cursor", filters.cursor);
    const query = params.toString();
    return request<import("../types/code-exercise").CodeExerciseListResponse>(
      `/api/v1/learner/code-exercises${query ? `?${query}` : ""}`,
    );
  },
  detail: (exerciseId: string) =>
    request<import("../types/code-exercise").LearnerCodeExerciseDetail>(
      `/api/v1/learner/code-exercises/${encodeURIComponent(exerciseId)}`,
    ),
  saveCode: (exerciseId: string, code: string, expectedSaveVersion: number) =>
    request<import("../types/code-exercise").SaveLearnerCodeResponse>(
      `/api/v1/learner/code-exercises/${encodeURIComponent(exerciseId)}/code`,
      {
        method: "PUT",
        body: JSON.stringify({
          code,
          expected_save_version: expectedSaveVersion,
        }),
      },
    ),
  runCode: (exerciseId: string, code: string, stdin: string) =>
    request<import("../types/code-exercise").CodeRunResponse>(
      `/api/v1/learner/code-exercises/${encodeURIComponent(exerciseId)}/run`,
      {
        method: "POST",
        body: JSON.stringify({
          code,
          stdin,
        }),
      },
    ),

  checkPublic: (exerciseId: string, code: string, revisionId: string) =>
    request<import("../types/code-exercise").CodeGradeResponse>(
      `/api/v1/learner/code-exercises/${encodeURIComponent(exerciseId)}/check-public`,
      {
        method: "POST",
        body: JSON.stringify({ code, revision_id: revisionId }),
      },
    ),

  openHint: (exerciseId: string, level: number) =>
    request<import("../types/code-exercise").OpenCodeHintResponse>(
      `/api/v1/learner/code-exercises/${encodeURIComponent(exerciseId)}/hints/${level}`,
      { method: "POST" },
    ),

  submit: (exerciseId: string, code: string, revisionId: string) =>
    request<import("../types/code-exercise").SubmitCodeResponse>(
      `/api/v1/learner/code-exercises/${encodeURIComponent(exerciseId)}/submit`,
      {
        method: "POST",
        body: JSON.stringify({ code, revision_id: revisionId }),
      },
    ),

  gradeAll: (exerciseId: string, code: string, revisionId: string) =>
    request<import("../types/code-exercise").CodeGradeResponse>(
      `/api/v1/learner/code-exercises/${encodeURIComponent(exerciseId)}/grade`,
      {
        method: "POST",
        body: JSON.stringify({ code, revision_id: revisionId }),
      },
    ),
};

export const contentManagerDashboardApi = {
  get: () =>
    request<import("../types/content-dashboard").ContentDashboardData>(
      "/api/v1/content-manager/dashboard",
    ),
};

export const adminStatisticsApi = {
  all: (days: import('../types/admin-statistics').StatisticsDays) =>
    request<import('../types/admin-statistics').StatisticsOverview & import('../types/admin-statistics').StatisticsCourses & import('../types/admin-statistics').StatisticsQuizzes>(`/api/v1/admin/statistics?days=${days}`),
  overview: (days: import('../types/admin-statistics').StatisticsDays) =>
    request<import('../types/admin-statistics').StatisticsOverview>(`/api/v1/admin/statistics/overview?days=${days}`),
  courses: (days: import('../types/admin-statistics').StatisticsDays) =>
    request<import('../types/admin-statistics').StatisticsCourses>(`/api/v1/admin/statistics/courses?days=${days}`),
  quizzes: (days: import('../types/admin-statistics').StatisticsDays) =>
    request<import('../types/admin-statistics').StatisticsQuizzes>(`/api/v1/admin/statistics/quizzes?days=${days}`),
};

export const authorCodeExerciseApi = {
  list: (search = "") =>
    request<import("../types/code-exercise-authoring").CodeExerciseListItem[]>(
      `/api/v1/code-exercises${
        search ? `?search=${encodeURIComponent(search)}` : ""
      }`,
    ),

  detail: (id: string) =>
    request<import("../types/code-exercise-authoring").CodeExerciseDetail>(
      `/api/v1/code-exercises/${encodeURIComponent(id)}`,
    ),

  create: (
    payload: import("../types/code-exercise-authoring").CodeExercisePayload,
  ) =>
    request<import("../types/code-exercise-authoring").SaveCodeExerciseResult>(
      "/api/v1/code-exercises",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  update: (
    id: string,
    payload: import("../types/code-exercise-authoring").CodeExercisePayload,
    editVersion: number,
  ) =>
    request<import("../types/code-exercise-authoring").SaveCodeExerciseResult>(
      `/api/v1/code-exercises/${encodeURIComponent(id)}/draft`,
      {
        method: "PUT",
        body: JSON.stringify({
          ...payload,
          edit_version: editVersion,
        }),
      },
    ),

  copy: (id: string) =>
    request<import("../types/code-exercise-authoring").SaveCodeExerciseResult>(
      `/api/v1/code-exercises/${encodeURIComponent(id)}/copy`,
      {
        method: "POST",
      },
    ),

  archive: (id: string) =>
    request<{ id: string; archived: boolean }>(
      `/api/v1/code-exercises/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    ),

  validate: (id: string, editVersion: number) =>
    request<import("../types/code-exercise-authoring").CodeExerciseCheckResult>(
      `/api/v1/code-exercises/${encodeURIComponent(id)}/validate`,
      {
        method: "POST",
        body: JSON.stringify({
          edit_version: editVersion,
        }),
      },
    ),

  publish: (id: string, editVersion: number) =>
    request<
      import("../types/code-exercise-authoring").PublishCodeExerciseResult
    >(`/api/v1/code-exercises/${encodeURIComponent(id)}/publish`, {
      method: "POST",
      body: JSON.stringify({
        edit_version: editVersion,
      }),
    }),
};

export const learnerOverviewApi = {
  get: () =>
    request<import("../types/learner-overview").LearnerOverview>(
      "/api/v1/learner/overview",
    ),

  recordLesson: (lessonId: string, action: "view" | "complete") =>
    request<import("../types/learner-overview").LessonActivityResponse>(
      `/api/v1/learner/overview/lessons/${encodeURIComponent(lessonId)}/activity`,
      {
        method: "POST",
        body: JSON.stringify({ action }),
      },
    ),
};
export type AuthoringNotification = {
  id: string;
  target_type: "lesson" | "question";
  target_id: string;
  title: string;
  reason: string;
  created_at: string;
  read_at: string | null;
};

export const authoringNotificationApi = {
  list: (offset = 0) =>
    request<{ items: AuthoringNotification[]; has_more: boolean }>(
      `/api/v1/authoring-notifications?offset=${offset}`,
    ),
  unreadCount: () =>
    request<{ count: number }>("/api/v1/authoring-notifications/unread-count"),
  markRead: (id: string) =>
    request<{ id: string; read_at: string }>(
      `/api/v1/authoring-notifications/${encodeURIComponent(id)}/read`,
      { method: "PATCH" },
    ),
};

export type UserNotification = {
  id: string;
  event_type:
    | "discussion_reply"
    | "discussion_moderation"
    | "report_resolved"
    | "authoring_change"
    | "content_published"
    | "discussion_report"
    | "course_request_created"
    | "course_request_comment";
  target_type:
    | "post"
    | "comment"
    | "report"
    | "lesson"
    | "question"
    | "quiz"
    | "code_exercise"
    | "course"
    | "course_request"
    | "course_request_comment";
  target_id: string;
  title: string;
  body: string;
  href: string;
  created_at: string;
  read_at: string | null;
  metadata: Record<string, unknown>;
};

export type UserNotificationPage = {
  items: UserNotification[];
  total: number;
  unread: number;
  offset: number;
  limit: number;
};

export const userNotificationApi = {
  list: (offset = 0, unreadOnly = false) =>
    request<UserNotificationPage>(
      "/api/v1/user-notifications?offset=" +
        offset +
        "&unread_only=" +
        unreadOnly,
    ),
  unreadCount: () =>
    request<{ count: number }>("/api/v1/user-notifications/unread-count"),
  markRead: (id: string) =>
    request<{ id: string; read_at: string }>(
      "/api/v1/user-notifications/" + encodeURIComponent(id) + "/read",
      { method: "PATCH" },
    ),
  following: (courseId: string) =>
    request<{ following: boolean }>(
      "/api/v1/user-notifications/follows/" + encodeURIComponent(courseId),
    ),
  follow: (courseId: string) =>
    request<{ following: boolean }>(
      "/api/v1/user-notifications/follows/" + encodeURIComponent(courseId),
      { method: "PUT" },
    ),
  unfollow: (courseId: string) =>
    request<{ following: boolean }>(
      "/api/v1/user-notifications/follows/" + encodeURIComponent(courseId),
      { method: "DELETE" },
    ),
};
