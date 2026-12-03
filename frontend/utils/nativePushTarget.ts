export type NativePushNotification = {
  id?: number;
  post_id?: number;
  event_id?: number;
};

type PushResponse = {
  notification?: {
    request?: {
      identifier?: string;
      content?: { data?: Record<string, unknown> };
    };
  };
};

function positiveId(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function nativePushTarget(response: unknown) {
  const request = (response as PushResponse | null)?.notification?.request;
  const data = request?.content?.data;
  if (!data) return null;

  const id = positiveId(data.notification_id);
  const post_id = positiveId(data.post_id);
  const event_id = positiveId(data.event_id);
  const casePush = data.notification_type === "council" || data.notification_type === "admin_reply";
  if (!id && !(casePush && post_id)) return null;

  return {
    key: request?.identifier || (id ? `notification:${id}` : `case:${post_id}`),
    notification: { id, post_id, event_id } satisfies NativePushNotification,
  };
}
