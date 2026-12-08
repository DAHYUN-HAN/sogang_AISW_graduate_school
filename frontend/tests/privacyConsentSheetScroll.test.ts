import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// 카드를 Pressable로 감싸면 카드가 터치를 먼저 잡아 천천히 끄는 스크롤이 막힌다.
// 2026-12-09: 모든 바닥 시트가 이 방식을 쓰도록 겉틀(BottomSheet)로 옮겼다.
test("동의 시트 본문은 Pressable 안에 있지 않아 끌어서 스크롤된다", () => {
  const sheet = readFileSync("components/BottomSheet.tsx", "utf8");
  assert.match(sheet, /<Pressable accessibilityLabel=\{closeLabel\} onPress=\{onClose\} style=\{StyleSheet\.absoluteFill\} \/>\s+<View\s+accessibilityViewIsModal\s+style=\{\[styles\.card,/);
  assert.doesNotMatch(sheet, /onPress=\{\(\) => undefined\}/);
  const source = readFileSync("components/PrivacyConsentSheet.tsx", "utf8");
  assert.match(source, /<BottomSheet visible=\{visible\} onClose=\{onClose\}/);
  assert.doesNotMatch(source, /onPress=\{\(\) => undefined\}/);
});
