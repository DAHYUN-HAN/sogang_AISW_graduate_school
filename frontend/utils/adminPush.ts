import type { AdminPushHistoryEvent, AdminPushManualRequest, AdminPushPolicy, AdminPushPolicyInput } from "../types";

export const PUSH_TITLE_MAX = 80;
export const PUSH_BODY_MAX = 240;
export const PUSH_SELECTED_MAX = 500;

export const PUSH_EVENT_LABELS: Record<AdminPushHistoryEvent, string> = {
  mutual_aid_intake: "상조회 신청 접수",
  suggestion_intake: "건의사항 접수",
  mutual_aid_result: "상조회 처리 결과",
  suggestion_result: "건의사항 답변",
  manual: "단체 발송",
};

const statusLabels: Record<string, string> = {
  pending: "발송 대기",
  queued: "발송 대기",
  sending: "발송 중",
  sent: "Expo 접수",
  accepted: "FCM 접수",
  delivered: "푸시 서비스 전달",
  partial: "일부 전달",
  failed: "실패",
  unknown: "결과 미확인",
  skipped: "미발송",
};

const reasonLabels: Record<string, string> = {
  policy_disabled: "발송 정책 꺼짐",
  policy_changed: "발송 정책 변경",
  no_recipients: "대상 없음",
  no_device: "등록된 기기 없음",
  provider_disabled: "앱 푸시 비활성",
  ineligible: "발송 대상에서 제외됨",
  opted_out: "알림 수신 설정 꺼짐",
  case_unavailable: "접수 건을 확인할 수 없음",
  provider_setup_required: "푸시 서비스 설정 필요",
  fcm_sender_mismatch: "Firebase 프로젝트 불일치",
  outcome_unknown: "발송 결과 확인 필요",
  receipt_unavailable: "Expo 결과 조회 불가",
  device_not_registered: "기기 등록 해제",
  message_too_big: "메시지 크기 초과",
  provider_rate_limit: "발송 요청 제한 초과",
  provider_rejected: "푸시 서비스에서 거절됨",
  provider_error: "푸시 서비스 오류",
  superseded: "이후 처리 결과로 대체됨",
};

export function pushPolicyInput(policy: AdminPushPolicy): AdminPushPolicyInput {
  return {
    enabled: policy.enabled,
    audience: policy.audience,
    recipient_ids: policy.recipient_ids ?? policy.admin_ids ?? [],
    revision: policy.revision,
  };
}

export function isExplicitPushAudience(audience: AdminPushPolicyInput["audience"]) {
  return audience === "selected_admins" || audience === "selected_members";
}

export function appendPushPolicyRecipient(form: AdminPushPolicyInput, id: number): AdminPushPolicyInput | null {
  if (form.audience === "author" || !Number.isSafeInteger(id) || id <= 0) return null;
  const currentIds = isExplicitPushAudience(form.audience) ? form.recipient_ids : [];
  if (currentIds.includes(id) || currentIds.length >= PUSH_SELECTED_MAX) return null;
  return { ...form, audience: "selected_members", recipient_ids: [...currentIds, id] };
}

export function pushRecipientLabel(event: AdminPushHistoryEvent, nickname: string | null, username: string | null) {
  if (event === "suggestion_result") return "익명 제출자";
  return nickname || username || "계정 정보 없음";
}

export function pushStatusLabel(status: string) {
  return statusLabels[status] ?? "상태 확인 필요";
}

export function pushReasonLabel(reason: string | null) {
  return reason ? reasonLabels[reason] ?? "상세 결과 확인 필요" : null;
}

export function prepareManualPush(title: string, body: string, audience: AdminPushManualRequest["audience"], recipients: number[]) {
  const messageTitle = title.trim();
  const messageBody = body.trim();
  const userIds = audience === "selected" ? [...new Set(recipients)].sort((left, right) => left - right) : [];
  if (!messageTitle || !messageBody || [...messageTitle].length > PUSH_TITLE_MAX || [...messageBody].length > PUSH_BODY_MAX) return null;
  if (audience === "selected" && (userIds.length === 0 || userIds.length > PUSH_SELECTED_MAX)) return null;
  return { title: messageTitle, body: messageBody, audience, user_ids: userIds };
}

export function manualPushDraftKey(input: Omit<AdminPushManualRequest, "request_id">) {
  return JSON.stringify([input.title, input.body, input.audience, input.user_ids]);
}

export function preparePushDateRange(start: string, end: string) {
  const from_date = start.trim() || undefined;
  const to_date = end.trim() || undefined;
  const valid = (value: string | undefined) => {
    if (!value) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  if (!valid(from_date) || !valid(to_date) || (from_date && to_date && from_date > to_date)) return null;
  return { from_date, to_date };
}

export function createPushRequestId() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
