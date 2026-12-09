import { create as createAxiosClient, isAxiosError } from "axios";
import Constants from "expo-constants";
import { Platform } from "react-native";

import { useUserStore } from "../stores/userStore";
import { useNetworkStatusStore } from "../stores/networkStatusStore";
import { isNetworkError, isServerLoadError } from "../utils/networkError";
import type { NativePushRegistrationPayload } from "../utils/nativePushRegistration";
import type {
  AccountDeletionEmailRequest,
  AccountDeletionEmailRequestResult,
  AccountDeletionRequest,
  AccountDeletionResult,
  AccountDeletionVerifyRequest,
  ApiSuccess,
  AdminAccountSortKey,
  AdminDuesPaymentItem,
  AdminDuesPaymentSortKey,
  AdminListSort,
  AdminRosterItem,
  AdminRosterSortKey,
  AdminReportItem,
  AdminAuditLog,
  AdminPushAudienceMember,
  AdminPushEvent,
  AdminPushHistoryDetail,
  AdminPushHistoryFilter,
  AdminPushHistoryRow,
  AdminPushManualRequest,
  AdminPushPolicy,
  AdminPushPolicyInput,
  AdminDashboardOverview,
  AdminStats,
  AdminUserItem,
  BannerItem,
  BannerPayload,
  Board,
  AuthSession,
  BlockedUserItem,
  BoardGroup,
  CommentNode,
  EventItem,
  EventPayload,
  FAQItem,
  DuesPayerSearchItem,
  DuesPaymentImportResult,
  DuesPaymentWritePayload,
  DuesRosterImportResult,
  NotificationItem,
  NotificationSettings,
  NoticePoll,
  NoticePollBulkRosterPreview,
  NoticePollDuesReport,
  NoticePollDuesResponseSummary,
  NoticePollPayload,
  NoticePollParticipant,
  NoticePollRosterCandidate,
  MediaAsset,
  MajorOption,
  PostDetail,
  PostListItem,
  SearchResult,
  UserActivityItem,
  UserMe,
  ReportStatus,
  PrivacyPolicyVersion,
  RegistrationOptions,
} from "../types";
import {
  createKeyedSingleFlight,
  resolveApiBaseUrl,
  resolveAuthEmailTimeoutMs,
  resolveMediaUploadTimeoutMs,
  shouldRetryWithCurrentAccessToken,
} from "../utils/apiRuntime";
import { mediaAccessEndpoint } from "../utils/mediaAccess";

// 요청마다 앱 전체 실패 화면(LoadError·네트워크 오류)을 켜지 않게 할 수 있다.
// 실패를 자기 자리에서 따로 보여 주는 곳(투표 참여자 시트)이 쓴다.
declare module "axios" {
  interface AxiosRequestConfig {
    skipAppErrorOverlay?: boolean;
    _sessionGeneration?: number;
  }
}

export type SessionMutationOptions = {
  skipAppErrorOverlay?: boolean;
  sessionGeneration?: number;
};

function getApiBaseUrl() {
  const expoConstants = Constants as any;
  const hostUri =
    Constants.expoConfig?.hostUri ??
    expoConstants.manifest2?.extra?.expoGo?.debuggerHost ??
    expoConstants.manifest?.debuggerHost;

  return resolveApiBaseUrl({
    configuredUrl: process.env.EXPO_PUBLIC_API_URL,
    platform: Platform.OS,
    expoHostUri: typeof hostUri === "string" ? hostUri : null,
    isDevelopment: __DEV__,
  });
}

export const API_BASE_URL = getApiBaseUrl();
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, "");
export const AUTH_EMAIL_TIMEOUT_MS = resolveAuthEmailTimeoutMs(
  process.env.EXPO_PUBLIC_AUTH_EMAIL_TIMEOUT_MS,
);
export const MEDIA_UPLOAD_TIMEOUT_MS = resolveMediaUploadTimeoutMs(
  process.env.EXPO_PUBLIC_MEDIA_UPLOAD_TIMEOUT_MS,
);

export const api = createAxiosClient({
  baseURL: API_BASE_URL,
  timeout: 10000,
});

const publicApi = createAxiosClient({
  baseURL: API_BASE_URL,
  timeout: 10000,
});

for (const client of [api, publicApi]) {
  client.interceptors.response.use(response => response, error => {
    if ((error as { config?: { skipAppErrorOverlay?: boolean } } | null)?.config?.skipAppErrorOverlay) return Promise.reject(error);
    if (isNetworkError(error)) useNetworkStatusStore.getState().markDisconnected();
    else if (isServerLoadError(error)) useNetworkStatusStore.getState().markServerFailed();
    return Promise.reject(error);
  });
}

const refreshSession = createKeyedSingleFlight(async (sessionKey: string) => {
  const [sessionGeneration, refreshToken] = JSON.parse(sessionKey) as [number, string];
  const origin = useUserStore.getState();
  if (origin.sessionGeneration !== sessionGeneration || origin.refreshToken !== refreshToken) {
    throw new Error("Session changed before the refresh request could be sent.");
  }
  const response = await publicApi.post<
    ApiSuccess<Omit<AuthSession, "user">>
  >("/auth/refresh", {
    refresh_token: refreshToken,
  });
  const currentSession = useUserStore.getState();
  if (
    !currentSession.user ||
    currentSession.refreshToken !== refreshToken ||
    currentSession.sessionGeneration !== sessionGeneration
  ) {
    throw new Error("Session changed while the refresh request was in flight.");
  }

  currentSession.setSession({
    access_token: response.data.data.access_token,
    refresh_token: response.data.data.refresh_token,
    user: currentSession.user,
  }, { preserveSession: true });
  return response.data.data.access_token;
});

type MutableRequestHeaders = {
  Authorization?: string;
  authorization?: string;
  get?: (name: string) => unknown;
  set?: (name: string, value: string) => void;
};

function requestAuthorization(headers: unknown): unknown {
  if (!headers || typeof headers !== "object") return undefined;
  const candidate = headers as MutableRequestHeaders;
  if (typeof candidate.get === "function") {
    return candidate.get("Authorization");
  }
  return candidate.Authorization ?? candidate.authorization;
}

function setRequestAuthorization(
  request: { headers?: unknown },
  accessToken: string,
) {
  const headers = (request.headers ?? {}) as MutableRequestHeaders;
  if (typeof headers.set === "function") {
    headers.set("Authorization", `Bearer ${accessToken}`);
  } else {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  request.headers = headers;
}

api.interceptors.request.use((config) => {
  const session = useUserStore.getState();
  if (config._sessionGeneration !== undefined && config._sessionGeneration !== session.sessionGeneration) {
    throw new Error("Session changed before the API request could be sent.");
  }
  // Axios retains this in-memory field on retries; never send it as a header.
  config._sessionGeneration ??= session.sessionGeneration;
  const token = session.accessToken;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const session = useUserStore.getState();
    // An old login's 401 must neither retry with a new login nor clear it.
    if (error.response?.status === 401 && originalRequest?._sessionGeneration !== session.sessionGeneration) {
      return Promise.reject(error);
    }
    const requestUrl = String(originalRequest?.url ?? "");
    const isRefreshRequest = requestUrl.includes("/auth/refresh");

    if (error.response?.status === 401 && isRefreshRequest) {
      useUserStore.getState().clearSession();
      return Promise.reject(error);
    }

    const refreshToken = session.refreshToken;
    if (error.response?.status === 401 && refreshToken && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      if (
        shouldRetryWithCurrentAccessToken(
          requestAuthorization(originalRequest.headers),
          session.accessToken,
        )
      ) {
        setRequestAuthorization(originalRequest, session.accessToken as string);
        return api(originalRequest);
      }

      let accessToken: string;
      try {
        accessToken = await refreshSession(JSON.stringify([session.sessionGeneration, refreshToken]));
      } catch (refreshError) {
        const currentSession = useUserStore.getState();
        if (!isNetworkError(refreshError) && currentSession.refreshToken === refreshToken
          && currentSession.sessionGeneration === session.sessionGeneration) {
          currentSession.clearSession();
        }
        return Promise.reject(error);
      }

      setRequestAuthorization(originalRequest, accessToken);
      return api(originalRequest);
    } else if (error.response?.status === 401 && requestUrl && !requestUrl.includes("/auth/")) {
      useUserStore.getState().clearSession();
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  login: async (payload: { email: string; password: string }) => {
    const response = await api.post<ApiSuccess<AuthSession>>("/auth/login", payload);
    return response.data;
  },
  requestRegisterVerification: async (payload: { email: string }) => {
    const response = await api.post<ApiSuccess<{ email: string; expires_in: number; resend_in?: number; email_sent: boolean }>>(
      "/auth/register/request-verification",
      payload,
      { timeout: AUTH_EMAIL_TIMEOUT_MS },
    );
    return response.data;
  },
  verifyRegisterEmail: async (payload: { email: string; code: string }) => {
    const response = await api.post<ApiSuccess<{ verification_token: string; expires_in: number }>>(
      "/auth/register/verify-email",
      payload
    );
    return response.data;
  },
  register: async (payload: {
    verification_token: string;
    password: string;
    nickname: string;
    cohort: string;
    major: string;
    phone: string;
    privacy_policy_version: string;
    privacy_policy_body_sha256?: string;
    privacy_consent: boolean;
    company?: string;
    job_title?: string;
    position?: string;
  }) => {
    const response = await api.post<ApiSuccess<AuthSession>>("/auth/register", payload);
    return response.data;
  },
  logout: async (refreshToken: string) => {
    const response = await api.post<ApiSuccess<{ logged_out: boolean }>>("/auth/logout", {
      refresh_token: refreshToken,
    });
    return response.data;
  },
  requestPasswordReset: async (payload: { email: string }) => {
    const response = await api.post<ApiSuccess<{ accepted: boolean; expires_in: number; resend_in: number; email_sent?: boolean }>>(
      "/auth/password-reset/request",
      payload,
      { timeout: AUTH_EMAIL_TIMEOUT_MS },
    );
    return response.data;
  },
  verifyPasswordResetCode: async (payload: { email: string; code: string }) => {
    const response = await api.post<ApiSuccess<{ verification_token: string; expires_in: number }>>(
      "/auth/password-reset/verify-code",
      payload
    );
    return response.data;
  },
  confirmPasswordReset: async (payload: { token: string; new_password: string }) => {
    const response = await api.post<ApiSuccess<{ changed: boolean }>>("/auth/password-reset/confirm", payload);
    return response.data;
  },
};

export const registrationApi = {
  getOptions: async () => {
    const response = await api.get<ApiSuccess<RegistrationOptions>>("/registration/options");
    return response.data;
  },
  getAdminMajors: async (sessionGeneration?: number) => {
    const response = await api.get<ApiSuccess<MajorOption[]>>("/registration/admin/majors", {
      skipAppErrorOverlay: true,
      _sessionGeneration: sessionGeneration,
    });
    return response.data;
  },
  createMajor: async (payload: { name: string; sort_order?: number }, sessionGeneration?: number) => {
    const response = await api.post<ApiSuccess<MajorOption>>("/registration/admin/majors", payload, {
      skipAppErrorOverlay: true,
      _sessionGeneration: sessionGeneration,
    });
    return response.data;
  },
  updateMajor: async (
    majorId: number,
    payload: { name: string; sort_order?: number; is_active: boolean },
    sessionGeneration?: number,
  ) => {
    const response = await api.put<ApiSuccess<MajorOption>>(`/registration/admin/majors/${majorId}`, payload, {
      skipAppErrorOverlay: true,
      _sessionGeneration: sessionGeneration,
    });
    return response.data;
  },
  reorderMajors: async (majorIds: number[], expectedMajorIds: number[], sessionGeneration?: number) => {
    const response = await api.put<ApiSuccess<{ major_ids: number[] }>>(
      "/registration/admin/majors/reorder",
      { major_ids: majorIds, expected_major_ids: expectedMajorIds },
      { skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration },
    );
    return response.data;
  },
  getAdminPrivacyPolicy: async (sessionGeneration?: number) => {
    const response = await api.get<ApiSuccess<PrivacyPolicyVersion>>(
      "/registration/admin/privacy-policy",
      { skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration },
    );
    return response.data;
  },
  publishPrivacyPolicy: async (payload: { body: string; expected_version: string }, sessionGeneration?: number) => {
    const response = await api.post<ApiSuccess<PrivacyPolicyVersion>>(
      "/registration/admin/privacy-policy",
      payload,
      { skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration },
    );
    return response.data;
  },
  getConsentedPrivacyPolicy: async (sessionGeneration?: number) => {
    const response = await api.get<ApiSuccess<PrivacyPolicyVersion | null>>(
      "/registration/privacy-policy/consented",
      { skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration },
    );
    return response.data;
  },
};

export const boardApi = {
  removeAdminBoard: async (boardId: number) => {
    const response = await api.delete<ApiSuccess<{id:number; is_active:boolean; board_ids:number[]}>>(`/boards/admin/${boardId}`);
    return response.data;
  },
  getBoards: async () => {
    const response = await api.get<ApiSuccess<BoardGroup[]>>("/boards");
    return response.data;
  },
  getAdminBoards: async () => {
    const response = await api.get<ApiSuccess<Board[]>>("/boards/admin/all");
    return response.data;
  },
  createAdminBoard: async (payload: {
    name: string;
    slug: string;
    category: string;
    board_type: string;
    description?: string;
    sort_order?: number;
    allow_anonymous?: boolean;
    read_permission?: string;
    write_permission?: string;
    metadata?: Record<string, unknown>;
    is_active?: boolean;
  }) => {
    const response = await api.post<ApiSuccess<Board>>("/boards/admin", payload);
    return response.data;
  },
  updateAdminBoard: async (
    boardId: number,
    payload: Partial<{
      name: string;
      category: string;
      board_type: string;
      description?: string | null;
      sort_order: number;
      allow_anonymous: boolean;
      read_permission: string;
      write_permission: string;
      metadata?: Record<string, unknown>;
      expected_metadata?: Record<string, unknown> | null;
      is_active: boolean;
    }>,
    options?: { skipAppErrorOverlay?: boolean; sessionGeneration?: number },
  ) => {
    const response = await api.put<ApiSuccess<Board>>(`/boards/admin/${boardId}`, payload, {
      skipAppErrorOverlay: options?.skipAppErrorOverlay,
      _sessionGeneration: options?.sessionGeneration,
    });
    return response.data;
  },
  archiveCurrentCouncil: async (
    payload: { council_number: number; expected_current_metadata: Record<string, unknown> | null },
    sessionGeneration: number,
  ) => {
    const response = await api.post<ApiSuccess<{ current_board: Board; past_board: Board }>>(
      "/boards/admin/council-introduction/archive",
      payload,
      { skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration },
    );
    return response.data;
  },
};

export const bannerApi = {
  getBanners: async (params?: { placement?: "home"; include_inactive?: boolean }) => {
    const response = await api.get<ApiSuccess<BannerItem[]>>("/banners", { params });
    return response.data;
  },
  createBanner: async (payload: BannerPayload, sessionGeneration: number) => {
    const response = await api.post<ApiSuccess<BannerItem>>("/banners", payload, { _sessionGeneration: sessionGeneration });
    return response.data;
  },
  updateBanner: async (bannerId: number, payload: Partial<BannerPayload>, sessionGeneration: number) => {
    const response = await api.put<ApiSuccess<BannerItem>>(`/banners/${bannerId}`, payload, { _sessionGeneration: sessionGeneration });
    return response.data;
  },
  deleteBanner: async (bannerId: number, sessionGeneration: number) => {
    const response = await api.delete<ApiSuccess<{ id: number; is_active: boolean }>>(`/banners/${bannerId}`, { _sessionGeneration: sessionGeneration });
    return response.data;
  },
  deleteBannerPermanently: async (bannerId: number, sessionGeneration: number) => {
    const response = await api.delete<ApiSuccess<{ id: number; deleted: boolean }>>(`/banners/${bannerId}`, {
      params: { permanent: true }, _sessionGeneration: sessionGeneration, skipAppErrorOverlay: true,
    });
    return response.data;
  },
  reorderBanners: async (bannerIds: number[], expectedBannerIds: number[], sessionGeneration: number) => {
    const response = await api.put<ApiSuccess<BannerItem[]>>(
      "/banners/reorder",
      { banner_ids: bannerIds, expected_banner_ids: expectedBannerIds },
      { skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration },
    );
    return response.data;
  },
};

export const pollApi = {
  get: async (postId: number) => (await api.get<ApiSuccess<NoticePoll>>(`/posts/${postId}/poll`)).data,
  vote: async (postId: number, revision: number, answers: NoticePoll["my_answers"]) =>
    (await api.put<ApiSuccess<NoticePoll>>(`/posts/${postId}/poll/vote`, {revision, answers})).data,
  participants: async (postId: number, page: number, optionId?: number, questionId?: number, participation: "voted" | "not_voted" = "voted") =>
    (await api.get<ApiSuccess<NoticePollParticipant[]>>(`/posts/${postId}/poll/participants`, {params: {page, size: 20, option_id: optionId, question_id: questionId, participation},
      // 참여자 시트는 실패를 시트 안에서만 보여 준다. 뒤의 공지 화면은 그대로 둔다.
      skipAppErrorOverlay: true})).data,
  close: async (postId: number, questionId?: number) => (await api.post<ApiSuccess<NoticePoll>>(`/posts/${postId}/poll/close`, null, {params: {question_id: questionId}})).data,
};

const adminPollDuesPath = (postId: number, questionId: number) =>
  `/posts/${postId}/poll/questions/${questionId}/dues`;

export const adminPollDuesApi = {
  report: async (postId: number, questionId: number, sessionGeneration: number, params: {
    option_id?: number;
    paid_page: number;
    unpaid_page: number;
    unmatched_page: number;
    size: number;
  }, signal: AbortSignal) => (await api.get<ApiSuccess<NoticePollDuesReport>>(adminPollDuesPath(postId, questionId), {
    params: {...params, auto_match: true}, signal, skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration,
  })).data,
  responseSummary: async (postId: number, questionId: number, sessionGeneration: number, signal: AbortSignal) =>
    (await api.get<ApiSuccess<NoticePollDuesResponseSummary[]>>(`${adminPollDuesPath(postId, questionId)}/response-summary`, {
      signal, skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration,
    })).data,
  bulkCandidates: async (postId: number, questionId: number, sessionGeneration: number, optionId: number | undefined, signal: AbortSignal) =>
    (await api.get<ApiSuccess<NoticePollBulkRosterPreview>>(`${adminPollDuesPath(postId, questionId)}/bulk-roster-candidates`, {
      params: {option_id: optionId}, signal, skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration,
    })).data,
  linkBulkCandidates: async (postId: number, questionId: number, sessionGeneration: number, optionId: number | undefined, snapshot: string) =>
    (await api.post<ApiSuccess<{linked_count: number}>>(`${adminPollDuesPath(postId, questionId)}/bulk-roster-candidates`, {snapshot}, {
      params: {option_id: optionId}, skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration,
    })).data,
  candidates: async (postId: number, questionId: number, userId: number, sessionGeneration: number, search: string, signal: AbortSignal) =>
    (await api.post<ApiSuccess<NoticePollRosterCandidate[]>>(`${adminPollDuesPath(postId, questionId)}/participants/${userId}/roster-candidates`, {
      q: search || undefined,
    }, {
      signal, skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration,
    })).data,
  link: async (postId: number, questionId: number, userId: number, sessionGeneration: number, rosterMemberId: number | null, expectedRosterMemberId: number | null) =>
    (await api.put<ApiSuccess<{roster_member_id: number | null}>>(`${adminPollDuesPath(postId, questionId)}/participants/${userId}/roster-link`,
      {roster_member_id: rosterMemberId, expected_roster_member_id: expectedRosterMemberId},
      {skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration})).data,
  export: async (postId: number, questionId: number, sessionGeneration: number, optionId?: number) =>
    (await api.get<Blob>(`${adminPollDuesPath(postId, questionId)}/export`, {
      params: {option_id: optionId, auto_match: true}, responseType: "blob", skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration,
    })).data,
};

export const postApi = {
  // Existing post mutations include optional poll settings in the same save.
  getAdminPosts: async (params?: {
    page?: number;
    size?: number;
    q?: string;
    board_id?: number;
    board_category?: string;
    board_type?: string;
    board_ids?: string;
    case_status?: "processing" | "completed" | "rejected" | "received" | "answered";
    council_activity?: boolean;
    post_id?: number;
    event_notice_eligible?: boolean;
    notice_category?: "academic" | "event" | "other";
    status?: "draft" | "published" | "hidden" | "deleted";
    is_pinned?: boolean;
    is_notice?: boolean;
  }, options?: { skipAppErrorOverlay?: boolean }) => {
    const response = await api.get<ApiSuccess<PostListItem[]>>("/posts/admin/all", { params, ...options });
    return response.data;
  },
  getPosts: async (
    boardId: number,
    page: number,
    size: number,
    filters?: { q?: string; category?: string; status?: string; operation_status?: "active" | "ended"; sort?: "latest" | "popular" | "views" | "recruiting" }
  ) => {
    const response = await api.get<ApiSuccess<PostListItem[]>>(`/boards/${boardId}/posts`, {
      params: { page, size, ...filters },
    });
    return response.data;
  },
  getFeed: async (params: {
    scope: "notices" | "resources" | "council_activity";
    page: number;
    size: number;
    q?: string;
    notice_category?: "academic" | "event" | "other";
    sort?: "latest" | "popular" | "views";
    pin_priority?: boolean;
  }) => {
    const response = await api.get<ApiSuccess<PostListItem[]>>("/posts/feed", { params });
    return response.data;
  },
  getPostDetail: async (postId: number, forEdit = false) => {
    const response = await api.get<ApiSuccess<PostDetail>>(`/posts/${postId}`, { params: forEdit ? { for_edit: true } : undefined });
    return response.data;
  },
  createPost: async (
    boardId: number,
    payload: {
      poll?: NoticePollPayload | null;
      poll_revision?: number;
      title: string;
      content: string;
      is_anonymous?: boolean;
      category?: string;
      metadata?: Record<string, unknown>;
      attachment_ids?: number[];
      deadline_at?: string | null;
    }
  ) => {
    const response = await api.post<ApiSuccess<{ id: number }>>(`/boards/${boardId}/posts`, payload);
    return response.data;
  },
  updatePost: async (
    postId: number,
    payload: {
      poll?: NoticePollPayload | null;
      poll_revision?: number;
      replace_evidence?: boolean;
      board_id?: number;
      title: string;
      content: string;
      is_anonymous?: boolean;
      category?: string;
      metadata?: Record<string, unknown>;
      attachment_ids?: number[];
      deadline_at?: string | null;
    }
  ) => {
    const response = await api.put<ApiSuccess<{ id: number }>>(`/posts/${postId}`, payload);
    return response.data;
  },
  replaceRepresentativeImage: async (postId: number, mediaId: number, options?: SessionMutationOptions) => {
    const response = await api.put<ApiSuccess<{ post_id: number; media_id: number }>>(
      `/posts/${postId}/representative-image`,
      { media_id: mediaId },
      { skipAppErrorOverlay: options?.skipAppErrorOverlay, _sessionGeneration: options?.sessionGeneration },
    );
    return response.data;
  },
  updateSuggestion: async (postId: number, payload: { status: string; admin_reply?: string; expected_revision?: number }) => {
    const response = await api.put<ApiSuccess<{ post_id: number; status: string; suggestion: PostDetail["suggestion"] }>>(
      `/posts/${postId}/suggestion`,
      payload
    );
    return response.data;
  },
  updateMutualAid: async (
    postId: number,
    payload: { status: "processing" | "completed" | "rejected"; rejection_reason?: string; expected_revision?: number }
  ) => {
    const response = await api.put<ApiSuccess<{ post_id: number; mutual_aid: PostDetail["mutual_aid"] }>>(
      `/posts/${postId}/mutual-aid`,
      payload
    );
    return response.data;
  },
  deletePost: async (postId: number) => {
    const response = await api.delete<ApiSuccess<{ id: number }>>(`/posts/${postId}`);
    return response.data;
  },
  toggleLike: async (postId: number) => {
    const response = await api.post<ApiSuccess<{ post_id: number; is_liked: boolean; like_count: number }>>(
      `/posts/${postId}/like`
    );
    return response.data;
  },
  toggleBookmark: async (postId: number) => {
    const response = await api.post<ApiSuccess<{ post_id: number; is_bookmarked: boolean }>>(
      `/posts/${postId}/bookmark`
    );
    return response.data;
  },
  setPin: async (postId: number, isPinned: boolean) => {
    const response = await api.put<ApiSuccess<{ post_id: number; is_pinned: boolean }>>(`/posts/${postId}/pin`, {
      is_pinned: isPinned,
    });
    return response.data;
  },
};

export const searchApi = {
  search: async (params: { q: string; scope?: string; board_id?: number; notice_category?: string; page?: number; size?: number }) => {
    const response = await api.get<ApiSuccess<SearchResult[]>>("/search", { params });
    return response.data;
  },
};

export const commentApi = {
  getComments: async (postId: number) => {
    const response = await api.get<ApiSuccess<CommentNode[]>>(`/posts/${postId}/comments`);
    return response.data;
  },
  createComment: async (postId: number, payload: { content: string; parent_id?: number | null }) => {
    const response = await api.post<ApiSuccess<{ id: number }>>(`/posts/${postId}/comments`, payload);
    return response.data;
  },
  updateComment: async (commentId: number, payload: { content: string }) => {
    const response = await api.put<ApiSuccess<{ id: number }>>(`/comments/${commentId}`, payload);
    return response.data;
  },
  deleteComment: async (commentId: number) => {
    const response = await api.delete<ApiSuccess<{ id: number }>>(`/comments/${commentId}`);
    return response.data;
  },
};

export const userApi = {
  checkNickname: async (nickname: string) => {
    const response = await api.get<ApiSuccess<{ nickname: string; available: boolean }>>("/users/nickname-availability", {
      params: { nickname },
    });
    return response.data;
  },
  getMe: async () => {
    const response = await api.get<ApiSuccess<UserMe>>("/users/me");
    return response.data;
  },
  updateMe: async (
    payload: Partial<
      Pick<UserMe, "major" | "phone" | "company" | "job_title" | "position" | "profile_image_url">
    >
  ) => {
    const response = await api.put<ApiSuccess<{ id: number }>>("/users/me", payload);
    return response.data;
  },
  verifyPassword: async (payload: { current_password: string }) => {
    const response = await api.post<ApiSuccess<{ valid: boolean }>>("/users/me/password/verify", payload);
    return response.data;
  },
  updatePassword: async (payload: { current_password: string; new_password: string }) => {
    const response = await api.put<ApiSuccess<{ changed: boolean }>>("/users/me/password", payload);
    return response.data;
  },
  deleteMe: async (payload: AccountDeletionRequest) => {
    const response = await api.delete<ApiSuccess<AccountDeletionResult>>("/users/me", { data: payload });
    return response.data;
  },
  requestAccountDeletion: async (payload: AccountDeletionEmailRequest) => {
    const response = await publicApi.post<ApiSuccess<AccountDeletionEmailRequestResult>>(
      "/auth/account-deletion/request",
      payload,
      { timeout: AUTH_EMAIL_TIMEOUT_MS },
    );
    return response.data;
  },
  verifyAccountDeletion: async (payload: AccountDeletionVerifyRequest) => {
    const response = await publicApi.post<ApiSuccess<AccountDeletionResult>>(
      "/auth/account-deletion/verify",
      payload
    );
    return response.data;
  },
  getActivity: async (params?: { type?: "posts" | "comments" | "bookmarks"; page?: number; size?: number }) => {
    const response = await api.get<ApiSuccess<UserActivityItem[]>>("/users/me/activity", { params });
    return response.data;
  },
  getBlockedUsers: async () => {
    const response = await api.get<ApiSuccess<BlockedUserItem[]>>("/users/me/blocks");
    return response.data;
  },
  blockUser: async (payload: { blocked_user_id: number; reason?: string }) => {
    const response = await api.post<ApiSuccess<{ id: number; blocked_user_id: number; duplicate: boolean }>>(
      "/users/me/blocks",
      payload
    );
    return response.data;
  },
  unblockUser: async (blockedUserId: number) => {
    const response = await api.delete<ApiSuccess<{ blocked_user_id: number; blocked: boolean }>>(
      `/users/me/blocks/${blockedUserId}`
    );
    return response.data;
  },
};

type EventRequestOptions = { skipAppErrorOverlay?: boolean };

export const eventApi = {
  getEvents: async (params?: { from_date?: string; to_date?: string; category?: string }, options?: EventRequestOptions) => {
    const response = await api.get<ApiSuccess<EventItem[]>>("/events", { params, ...options });
    return response.data;
  },
  getEvent: async (eventId: number, options?: EventRequestOptions) => {
    const response = await api.get<ApiSuccess<EventItem>>(`/events/${eventId}`, options);
    return response.data;
  },
  createEvent: async (payload: EventPayload, options?: EventRequestOptions) => {
    const response = await api.post<ApiSuccess<EventItem>>("/events", payload, options);
    return response.data;
  },
  updateEvent: async (eventId: number, payload: EventPayload, options?: EventRequestOptions) => {
    const response = await api.put<ApiSuccess<EventItem>>(`/events/${eventId}`, payload, options);
    return response.data;
  },
  deleteEvent: async (eventId: number, options?: EventRequestOptions) => {
    const response = await api.delete<ApiSuccess<{ id: number }>>(`/events/${eventId}`, options);
    return response.data;
  },
};

export const faqApi = {
  getFAQs: async (params?: { category?: string; include_inactive?: boolean }) => {
    const response = await api.get<ApiSuccess<FAQItem[]>>("/faqs", { params });
    return response.data;
  },
  reorderFAQs: async (faqIds: number[], expectedFaqIds: number[], sessionGeneration: number) => {
    const response = await api.put<ApiSuccess<{ faq_ids: number[] }>>(
      "/faqs/reorder",
      { faq_ids: faqIds, expected_faq_ids: expectedFaqIds },
      { skipAppErrorOverlay: true, _sessionGeneration: sessionGeneration },
    );
    return response.data;
  },
  createFAQ: async (payload: {
    question: string;
    answer: string;
    category?: string;
    sort_order?: number;
    is_active?: boolean;
  }) => {
    const response = await api.post<ApiSuccess<FAQItem>>("/faqs", payload);
    return response.data;
  },
  updateFAQ: async (
    faqId: number,
    payload: {
      question: string;
      answer: string;
      category?: string;
      sort_order?: number;
      is_active?: boolean;
    }
  ) => {
    const response = await api.put<ApiSuccess<FAQItem>>(`/faqs/${faqId}`, payload);
    return response.data;
  },
  deleteFAQ: async (faqId: number) => {
    const response = await api.delete<ApiSuccess<{ id: number }>>(`/faqs/${faqId}`);
    return response.data;
  },
};

export const notificationApi = {
  getNotifications: async (page = 1, size = 30) => {
    const response = await api.get<ApiSuccess<NotificationItem[]>>("/notifications", { params: { page, size } });
    return response.data;
  },
  markRead: async (notificationId: number) => {
    const response = await api.put<ApiSuccess<{ id: number; is_read: boolean }>>(
      `/notifications/${notificationId}/read`
    );
    return response.data;
  },
  getSettings: async () => {
    const response = await api.get<ApiSuccess<NotificationSettings>>("/notifications/settings/me");
    return response.data;
  },
  updateSettings: async (payload: NotificationSettings) => {
    const response = await api.put<ApiSuccess<NotificationSettings>>("/notifications/settings/me", payload);
    return response.data;
  },
  registerPushToken: async (payload: NativePushRegistrationPayload, sessionGeneration: number) => {
    const response = await api.post<ApiSuccess<{ id: number; registered: boolean }>>(
      "/notifications/push-token", payload, { _sessionGeneration: sessionGeneration },
    );
    return response.data;
  },
  deactivatePushToken: async (payload: { token: string; platform: string }, sessionGeneration: number) => {
    const response = await api.delete<ApiSuccess<{ registered: boolean }>>("/notifications/push-token", {
      data: payload, _sessionGeneration: sessionGeneration,
    });
    return response.data;
  },
};

export const mediaApi = {
  upload: async (
    file: { uri: string; name: string; type: string } | File,
    onProgress?: (progress: number) => void,
    isPrivate = false,
    options?: SessionMutationOptions,
  ) => {
    const formData = new FormData();
    formData.append("file", file as any);
    formData.append("private", String(isPrivate));
    const response = await api.post<ApiSuccess<MediaAsset>>("/media/uploads", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      skipAppErrorOverlay: options?.skipAppErrorOverlay,
      _sessionGeneration: options?.sessionGeneration,
      timeout: MEDIA_UPLOAD_TIMEOUT_MS,
      onUploadProgress: (event) => {
        if (event.total && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      },
    });
    return response.data;
  },
  getPrivateDownloadLink: async (mediaId: number) => {
    const response = await api.get<ApiSuccess<{ url: string; expires_in: number }>>(`/media/${mediaId}/download-link`);
    return response.data;
  },
  getAccessUrl: async (mediaId: number) => {
    try {
      const response = await api.get<ApiSuccess<{ url: string; expires_in: number }>>(mediaAccessEndpoint(mediaId));
      return response.data;
    } catch (error) {
      if (!isAxiosError(error) || error.response?.status !== 404) throw error;
      const legacyResponse = await api.get<ApiSuccess<{ url: string; expires_in: number }>>(`/media/${mediaId}/download-link`);
      return legacyResponse.data;
    }
  },
  getAccessUrlForPath: async (path: string) => {
    const response = await api.get<ApiSuccess<{ url: string; expires_in: number }>>("/media/access-url", {
      params: { path },
    });
    return response.data;
  },
};

export const reportApi = {
  reportPost: async (postId: number, payload: { reason: string; detail?: string }) => {
    const response = await api.post<ApiSuccess<{ id: number; status: string; duplicate: boolean }>>(
      `/posts/${postId}/report`,
      payload
    );
    return response.data;
  },
  reportComment: async (commentId: number, payload: { reason: string; detail?: string }) => {
    const response = await api.post<ApiSuccess<{ id: number; status: string; duplicate: boolean }>>(
      `/comments/${commentId}/report`,
      payload
    );
    return response.data;
  },
  getAdminReports: async (params?: { status?: ReportStatus | "all"; page?: number; size?: number }) => {
    const response = await api.get<ApiSuccess<AdminReportItem[]>>("/admin/reports", { params });
    return response.data;
  },
  updateAdminReport: async (reportId: number, payload: { status: ReportStatus }) => {
    const response = await api.put<ApiSuccess<AdminReportItem>>(`/admin/reports/${reportId}`, payload);
    return response.data;
  },
};

export const adminApi = {
  getDashboard: async (params?: { date?: string; post_page?: number; comment_page?: number; size?: number }) => {
    const response = await api.get<ApiSuccess<AdminDashboardOverview>>("/admin/dashboard", { params });
    return response.data;
  },
  getMain: async (params?: { mutual_page?: number; suggestion_page?: number; size?: number }) => {
    const response = await api.get<import("../types").ApiSuccess<import("../types").AdminMainOverview>>("/admin/main", { params });
    return response.data;
  },
  getStats: async () => {
    const response = await api.get<ApiSuccess<AdminStats>>("/admin/stats");
    return response.data;
  },
  getAuditLogs: async (params?: { page?: number; size?: number; action?: string }) => {
    const response = await api.get<ApiSuccess<AdminAuditLog[]>>("/admin/audit-logs", { params });
    return response.data;
  },
  getPushPolicies: async () => {
    const response = await api.get<ApiSuccess<AdminPushPolicy[]>>("/admin/push/policies");
    return response.data;
  },
  updatePushPolicy: async (event: AdminPushEvent, payload: AdminPushPolicyInput) => {
    const response = await api.put<ApiSuccess<AdminPushPolicy>>(`/admin/push/policies/${event}`, payload);
    return response.data;
  },
  getPushAudience: async (params: { kind: "admins" | "all"; search?: string; recipient_id?: number; page: number; size: number }) => {
    const response = await api.get<ApiSuccess<AdminPushAudienceMember[]>>("/admin/push/audience", { params });
    return response.data;
  },
  getPushHistory: async (params: AdminPushHistoryFilter) => {
    const response = await api.get<ApiSuccess<AdminPushHistoryRow[]>>("/admin/push/history", { params });
    return response.data;
  },
  getPushHistoryDetail: async (id: number, params: { recipient_page: number; recipient_size: number }) => {
    const response = await api.get<ApiSuccess<AdminPushHistoryDetail>>(`/admin/push/history/${id}`, { params });
    return response.data;
  },
  sendManualPush: async (payload: AdminPushManualRequest) => {
    const response = await api.post<ApiSuccess<AdminPushHistoryRow>>("/admin/push/manual", payload);
    return response.data;
  },
  dispatchEventReminders: async (targetDate?: string) => {
    const response = await api.post<ApiSuccess<{ target_date: string; created: number }>>(
      "/events/admin/dispatch-reminders",
      undefined,
      { params: targetDate ? { target_date: targetDate } : undefined }
    );
    return response.data;
  },
  syncPushReceipts: async () => {
    const response = await api.post<ApiSuccess<{ checked: number; delivered: number; failed: number }>>(
      "/notifications/admin/push-receipts/sync"
    );
    return response.data;
  },
  getUsers: async (params?: { q?: string; role?: "user" | "admin"; is_active?: boolean; page?: number; size?: number } & Partial<AdminListSort<AdminAccountSortKey>>) => {
    const response = await api.get<ApiSuccess<AdminUserItem[]>>("/users/admin/users", { params });
    return response.data;
  },
  updateUser: async (
    userId: number,
    payload: {
      role?: "user" | "admin";
      is_active?: boolean;
      enrollment_status?: "active" | "leave" | "graduated";
      nickname?: string;
      cohort?: string | null;
      major?: string | null;
      phone?: string | null;
      company?: string | null;
      job_title?: string | null;
      position?: string | null;
    }
  ) => {
    const response = await api.put<ApiSuccess<{ id: number; role: "user" | "admin"; is_active: boolean }>>(
      `/users/admin/users/${userId}`,
      payload
    );
    return response.data;
  },
  resetUserPassword: async (userId: number, payload: { new_password: string }) => {
    const response = await api.put<ApiSuccess<{ id: number; changed: boolean; sessions_revoked: number; push_tokens_deactivated: number; reset_tokens_invalidated: number }>>(
      `/users/admin/users/${userId}/password`, payload
    );
    return response.data;
  },
};

export const usageApi = {
  recordPageView: async (payload: { event_id: string; device_id: string; screen: import("../utils/usageTracking").UsageScreen }) => {
    const response = await api.post<ApiSuccess<{ accepted: boolean }>>("/usage/page-views", payload);
    return response.data;
  },
};

export const duesPayerApi = {
  search: async (q: string, boardId: number, size = 8) => {
    const response = await api.get<ApiSuccess<DuesPayerSearchItem[]>>("/dues-payers/search", {
      params: { q, board_id: boardId, size },
    });
    return response.data;
  },
  getAdminRoster: async (params?: { q?: string; page?: number; size?: number } & Partial<AdminListSort<AdminRosterSortKey>>) => {
    const response = await api.get<ApiSuccess<AdminRosterItem[]>>("/dues-payers/admin/roster", { params });
    return response.data;
  },
  getAdminPayments: async (params?: { q?: string; page?: number; size?: number } & Partial<AdminListSort<AdminDuesPaymentSortKey>>) => {
    const response = await api.get<ApiSuccess<AdminDuesPaymentItem[]>>("/dues-payers/admin/payments", { params });
    return response.data;
  },
  downloadImportExample: async (sessionGeneration: number) => {
    const response = await api.get<Blob>("/dues-payers/admin/import-example", {
      responseType: "blob",
      skipAppErrorOverlay: true,
      _sessionGeneration: sessionGeneration,
    });
    return response.data;
  },
  importRosterWorkbook: (file: File | { uri: string; name: string; type: string }) =>
    postDuesWorkbook<DuesRosterImportResult>("/dues-payers/admin/roster/import", file),
  importPaymentWorkbook: (file: File | { uri: string; name: string; type: string }) =>
    postDuesWorkbook<DuesPaymentImportResult>("/dues-payers/admin/payments/import", file),
  updatePayment: async (rosterMemberId: number, payload: DuesPaymentWritePayload) => {
    const response = await api.put<ApiSuccess<AdminDuesPaymentItem>>(
      `/dues-payers/admin/payments/${rosterMemberId}`,
      payload,
    );
    return response.data;
  },
};

async function postDuesWorkbook<Result>(
  path: string,
  file: File | { uri: string; name: string; type: string },
) {
  const formData = new FormData();
  formData.append("file", file as any);
  const response = await api.post<ApiSuccess<Result>>(
    path,
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: MEDIA_UPLOAD_TIMEOUT_MS,
    },
  );
  return response.data;
}
