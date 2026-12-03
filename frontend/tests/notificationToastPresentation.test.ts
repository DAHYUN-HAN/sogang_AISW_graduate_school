import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { nativePushTarget } from "../utils/nativePushTarget";

const notification = readFileSync("components/NotificationBootstrap.tsx", "utf8");

// 2026-10-11 사용자 요청: 상단바(시계·와이파이)와 겹치지 않게 그 아래 8에 띄운다.
test("토스트는 상단바 아래 8px에 뜬다", () => {
  assert.match(notification, /useSafeAreaInsets\(\)/);
  assert.match(notification, /position: "absolute",[\s\S]{0,120}top: insets\.top \+ 8,/);
});

// 2026-10-11 사용자 요청: 배너는 4초 뒤 서서히(페이드 아웃) 사라지고, 위·왼쪽·오른쪽으로 밀어서 치울 수 있다.
test("배너는 4초 뒤 서서히 사라지고 밀어서 치울 수 있다", () => {
  assert.match(notification, /BANNER_AUTO_HIDE_MS = 4_000/);
  assert.match(notification, /Animated\.timing\(opacity, \{ toValue: 0, duration: BANNER_FADE_OUT_MS/);
  assert.match(notification, /\}, BANNER_AUTO_HIDE_MS\);/);
  assert.match(notification, /<Animated\.View\s+\{\.\.\.panResponder\.panHandlers\}/);
  assert.match(notification, /onMoveShouldSetPanResponder: \(_, gesture\) => Math\.abs\(gesture\.dx\) > 8 \|\| gesture\.dy < -8/);
});

// 2026-10-11 사용자 요청: 앱 안 배너·웹 알림 창으로 연 글은 보던 탭 위에 열어 뒤로가기로 원래 화면에 돌아간다.
test("앱을 쓰다가 누른 알림은 보던 화면 위에 글을 연다", () => {
  assert.match(notification, /setVisibleNotification\(null\);\s*await openNotificationOverCurrentScreen\(target\);/);
  assert.match(notification, /showWebNotification\([^)]*\) => \{ void openNotificationOverCurrentScreen\(newest\); \}\);/);
  assert.match(notification, /async function openNotificationOverCurrentScreen[\s\S]{0,300}navigateToRoute\(route\.split\("\?"\)\[0\]\)/);
});

test("기기 알림을 눌러 앱을 시작하면 인증과 내비게이터 준비 후 마지막 응답을 처리한다", () => {
  assert.match(notification, /useRootNavigationState\(\)\?\.key/);
  assert.match(notification, /if \(!isAuthenticated \|\| !navigationKey\) return/);
  assert.match(notification, /addNotificationResponseReceivedListener\?\.\(consumeResponse\)/);
  assert.match(notification, /getLastNotificationResponseAsync\?\.\(\)\.then\(consumeResponse\)/);
  assert.match(notification, /clearLastNotificationResponseAsync\?\.\(\)/);
});

test("알림함 항목이 없는 원우회 푸시는 접수 건을 열고 단체 발송은 특정 글을 열지 않는다", () => {
  const response = (data: Record<string, unknown>) => ({
    notification: { request: { identifier: "push-request", content: { data } } },
  });
  assert.deepEqual(nativePushTarget(response({ notification_type: "council", post_id: 42 })), {
    key: "push-request",
    notification: { id: undefined, post_id: 42, event_id: undefined },
  });
  assert.equal(nativePushTarget(response({ notification_type: "manual", post_id: 42 })), null);
  assert.equal(nativePushTarget(response({ notification_type: "council", post_id: "bad" })), null);
});
