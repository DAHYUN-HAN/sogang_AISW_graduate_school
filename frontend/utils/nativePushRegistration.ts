export type NativePushRegistrationPayload =
  | { token: string; platform: "android"; provider: "fcm" }
  | { token: string; platform: "ios" };

export type NativePushToken = { type: string; data: unknown };

export type NativePushNotifications = {
  getPermissionsAsync: () => Promise<{ status: string }>;
  requestPermissionsAsync: () => Promise<{ status: string }>;
  getExpoPushTokenAsync: (options: { projectId: string }) => Promise<{ data: string }>;
  getDevicePushTokenAsync: () => Promise<NativePushToken>;
  addPushTokenListener: (listener: (token: NativePushToken) => void) => { remove: () => void };
  setNotificationChannelAsync?: (channelId: string, channel: {
    name: string;
    importance: number;
    vibrationPattern: number[];
    lightColor: string;
  }) => Promise<unknown>;
  AndroidImportance?: { MAX?: number };
};

let pendingRegistration = Promise.resolve();
let loggingOutGeneration: number | undefined;

export function waitForPushTokenRegistrationOnLogout(sessionGeneration: number) {
  loggingOutGeneration = sessionGeneration;
  return pendingRegistration;
}

export function startNativePushRegistration({
  platform,
  projectId,
  notifications,
  sessionGeneration,
  isCurrentSession,
  register,
  getStored,
  store,
  retire,
}: {
  platform: "android" | "ios";
  projectId?: string;
  notifications: NativePushNotifications;
  sessionGeneration: number;
  isCurrentSession: () => boolean;
  register: (payload: NativePushRegistrationPayload) => Promise<unknown>;
  getStored: () => Promise<string | null>;
  store: (token: string) => Promise<unknown>;
  retire: (token: string) => Promise<unknown>;
}) {
  let active = true;
  let storedToken: string | undefined;
  let subscription: { remove: () => void } | undefined;
  let receivedNativeUpdate = false;
  const canRegister = () => active && isCurrentSession() && loggingOutGeneration !== sessionGeneration;

  const enqueue = (payload: NativePushRegistrationPayload) => {
    if (!canRegister()) return;
    // Serialize token changes across sessions so a newer registration starts after any old POST.
    pendingRegistration = pendingRegistration.then(async () => {
      if (!canRegister() || payload.token === storedToken) return;
      await register(payload);
      if (!isCurrentSession()) return;
      const previous = payload.platform === "android" ? storedToken ?? await getStored().catch(() => null) : null;
      if (!isCurrentSession()) return;
      // Logout waits for this write before reading the token it must revoke.
      await store(payload.token);
      storedToken = payload.token;
      if (previous && previous !== payload.token && isCurrentSession()) {
        await retire(previous).catch(() => undefined);
      }
    }).catch(() => undefined);
  };

  const registerAndroidToken = (token: NativePushToken) => {
    if (token.type !== "android" || typeof token.data !== "string" || !token.data) return;
    enqueue({ token: token.data, platform: "android", provider: "fcm" });
    receivedNativeUpdate = true;
  };

  const initialize = async () => {
    if (platform === "android") {
      await notifications.setNotificationChannelAsync?.("default", {
        name: "기본 알림",
        importance: notifications.AndroidImportance?.MAX ?? 5,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#2761FF",
      });
    }
    if (!canRegister()) return;
    const current = await notifications.getPermissionsAsync();
    if (!canRegister()) return;
    const permission = current.status === "granted" ? current : await notifications.requestPermissionsAsync();
    if (!canRegister() || permission.status !== "granted") return;

    if (platform === "android") {
      subscription = notifications.addPushTokenListener(registerAndroidToken);
      const token = await notifications.getDevicePushTokenAsync();
      if (!receivedNativeUpdate) registerAndroidToken(token);
    } else if (projectId) {
      const { data } = await notifications.getExpoPushTokenAsync({ projectId });
      enqueue({ token: data, platform: "ios" });
    }
  };

  void initialize().catch(() => undefined);
  return () => {
    active = false;
    subscription?.remove();
  };
}
