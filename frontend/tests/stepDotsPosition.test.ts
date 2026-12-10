import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// 피그마 12/09 수정: 회원가입·비밀번호 찾기의 단계 점은 모든 단계·오류 화면에서 헤더 아래 24(화면 위에서 76),
// 제목 104(점 8 + 간격 20). 예전에는 화면마다 본문 위 여백을 따로 줘서 비밀번호 찾기 인증코드 단계만 4 아래(28)였다.
const dots = readFileSync("components/StepDots.tsx", "utf8");
const SCREENS = ["app/auth/register.tsx", "app/auth/password-reset.tsx"];

test("단계 점 공통 부품: 점 8×3·간격 6, 켜짐/꺼짐 색, 자리는 헤더 아래 24", () => {
  assert.match(dots, /export const STEP_DOTS_TOP = 24;/);
  assert.match(dots, /dots: \{ flexDirection: "row", gap: 6, marginTop: STEP_DOTS_TOP \}/);
  assert.match(dots, /dot: \{ width: 8, height: 8, borderRadius: 4, backgroundColor: STEP_DOT_COLORS\.off \}/);
  assert.match(dots, /dotActive: \{ backgroundColor: STEP_DOT_COLORS\.on \}/);
  assert.match(readFileSync("utils/stepDots.ts", "utf8"), /on: "#2761FF",\s+off: "#E1E4E9",/);
});

test("두 화면은 공통 단계 점을 본문 맨 앞에 두고, 본문에 위 여백을 따로 주지 않는다", () => {
  for (const path of SCREENS) {
    const source = readFileSync(path, "utf8");
    assert.match(source, /contentContainerStyle=\{styles\.content\} keyboardShouldPersistTaps="handled">\s+<StepDots activeStep=/, path);
    assert.match(source, /\n  content: \{ gap: 20, paddingHorizontal: 20, paddingBottom: \d+ \},/, path);
    // 단계별로 본문 여백을 덧붙이면 점이 다시 단계마다 어긋난다.
    assert.doesNotMatch(source, /contentContainerStyle=\{\[styles\.content,/, path);
    assert.doesNotMatch(source, /function StepDots|stepDot/, path);
  }
});

test("앱에서 단계 점을 따로 그리는 곳이 없다", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : path.endsWith(".tsx") ? [path.split("\\").join("/")] : [];
    });
  for (const path of [...walk("app"), ...walk("components")]) {
    if (path.endsWith("components/StepDots.tsx")) continue;
    assert.doesNotMatch(readFileSync(path, "utf8"), /STEP_DOT_COLORS/, `${path}가 단계 점을 따로 그린다`);
  }
});
