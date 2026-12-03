import assert from "node:assert/strict";
import test from "node:test";

import {
  type NativePushRegistrationPayload,
  type NativePushToken,
  startNativePushRegistration,
  waitForPushTokenRegistrationOnLogout,
} from "../utils/nativePushRegistration";

function flush() {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

let nextGeneration = 0;

function harness(platform: "android" | "ios", nativeToken?: Promise<NativePushToken>, initialStoredToken?: string) {
  let current = true;
  let listener: ((token: NativePushToken) => void) | undefined;
  let submit: (payload: NativePushRegistrationPayload) => Promise<void> = async () => undefined;
  const operations: string[] = [];
  const registrations: NativePushRegistrationPayload[] = [];
  const stored: string[] = [];
  const retired: string[] = [];
  const storedAtRetirement: (string | undefined)[] = [];
  const sessionGeneration = ++nextGeneration;
  const stop = startNativePushRegistration({
    platform,
    projectId: platform === "ios" ? "expo-project-id" : undefined,
    sessionGeneration,
    isCurrentSession: () => current,
    notifications: {
      async setNotificationChannelAsync(id) { operations.push(id); },
      async getPermissionsAsync() {
        operations.push("permissions");
        return { status: "granted" };
      },
      async requestPermissionsAsync() {
        assert.fail("Permission is already present");
      },
      async getDevicePushTokenAsync() {
        operations.push("native");
        return nativeToken ?? { type: "android", data: "initial-native" };
      },
      async getExpoPushTokenAsync({ projectId }) {
        operations.push(projectId);
        return { data: "ExpoPushToken[test]" };
      },
      addPushTokenListener(callback) {
        listener = callback;
        return { remove: () => { operations.push("removed"); } };
      },
    },
    async register(payload) {
      registrations.push(payload);
      await submit(payload);
    },
    async getStored() { return stored.at(-1) ?? initialStoredToken ?? null; },
    async store(token) { stored.push(token); },
    async retire(token) {
      retired.push(token);
      storedAtRetirement.push(stored.at(-1));
    },
  });
  return {
    operations, registrations, stored, retired, storedAtRetirement, stop, sessionGeneration,
    replaceSession() { current = false; },
    refresh(token: string) { listener?.({ type: "android", data: token }); },
    setSubmit(value: typeof submit) { submit = value; },
  };
}

test("Android registers native FCM tokens at startup and on native rotation", async () => {
  const view = harness("android");
  await flush();
  view.refresh("rotated-native");
  view.refresh("rotated-native");
  await flush();
  view.stop();

  assert.deepEqual(view.operations, ["default", "permissions", "native", "removed"]);
  assert.deepEqual(view.registrations, [
    { token: "initial-native", platform: "android", provider: "fcm" },
    { token: "rotated-native", platform: "android", provider: "fcm" },
  ]);
  assert.deepEqual(view.stored, ["initial-native", "rotated-native"]);
});

test("iOS keeps Expo registration and its existing request shape", async () => {
  const view = harness("ios");
  await flush();
  view.stop();

  assert.deepEqual(view.operations, ["permissions", "expo-project-id"]);
  assert.deepEqual(view.registrations, [{ token: "ExpoPushToken[test]", platform: "ios" }]);
  assert.deepEqual(view.stored, ["ExpoPushToken[test]"]);
});

test("an upgrading Android device retires only its legacy Expo token after successful FCM registration", async () => {
  const response = deferred<void>();
  const view = harness("android", undefined, "ExponentPushToken[previous]");
  view.setSubmit(() => response.promise);
  await flush();
  assert.deepEqual(view.retired, []);

  response.resolve();
  await flush();
  view.stop();

  assert.deepEqual(view.stored, ["initial-native"]);
  assert.deepEqual(view.retired, ["ExponentPushToken[previous]"]);
});

test("Android rotation retires the previous native token after storing the replacement", async () => {
  const view = harness("android", undefined, "initial-native");
  await flush();
  assert.deepEqual(view.retired, [], "startup must not retire the FCM token just registered");

  view.setSubmit(async () => { throw new Error("registration failed"); });
  view.refresh("rotated-native");
  await flush();
  assert.deepEqual(view.stored, ["initial-native"]);
  assert.deepEqual(view.retired, []);

  view.setSubmit(async () => undefined);
  view.refresh("rotated-native");
  await flush();
  view.stop();

  assert.deepEqual(view.stored, ["initial-native", "rotated-native"]);
  assert.deepEqual(view.retired, ["initial-native"]);
  assert.deepEqual(view.storedAtRetirement, ["rotated-native"]);
});

test("Android retires a previously stored native token when it changed while the app was closed", async () => {
  const view = harness("android", undefined, "previous-native");
  await flush();
  view.stop();

  assert.deepEqual(view.retired, ["previous-native"]);
  assert.deepEqual(view.storedAtRetirement, ["initial-native"]);
});

test("a native refresh arriving during initial lookup takes precedence", async () => {
  const lookup = deferred<NativePushToken>();
  const view = harness("android", lookup.promise);
  await flush();
  view.refresh("current");
  lookup.resolve({ type: "android", data: "outdated" });
  await flush();
  view.stop();

  assert.deepEqual(view.registrations.map(({ token }) => token), ["current"]);
});

test("an old session cannot register a late initial token or refresh callback", async () => {
  const lookup = deferred<NativePushToken>();
  const view = harness("android", lookup.promise);
  await flush();
  view.replaceSession();
  view.refresh("old-refresh");
  lookup.resolve({ type: "android", data: "old-initial" });
  await flush();
  view.stop();

  assert.deepEqual(view.registrations, []);
  assert.deepEqual(view.stored, []);
});

test("a registration result from a replaced session cannot overwrite the stored token", async () => {
  const response = deferred<void>();
  const view = harness("android");
  view.setSubmit(() => response.promise);
  await flush();
  view.replaceSession();
  response.resolve();
  await flush();
  view.stop();

  assert.equal(view.registrations.length, 1);
  assert.deepEqual(view.stored, []);
});

test("logout can revoke an in-flight token and blocks further refresh registrations", async () => {
  const response = deferred<void>();
  const view = harness("android");
  view.setSubmit(() => response.promise);
  await flush();
  const settled = waitForPushTokenRegistrationOnLogout(view.sessionGeneration);
  view.refresh("too-late-for-logout");
  response.resolve();
  await settled;
  await flush();
  view.stop();

  assert.deepEqual(view.registrations.map(({ token }) => token), ["initial-native"]);
  assert.deepEqual(view.stored, ["initial-native"]);
});
