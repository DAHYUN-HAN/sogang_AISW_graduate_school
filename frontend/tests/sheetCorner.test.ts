import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// 피그마 수정 요청 2번(2026-12-08 반영): 아래에서 올라오는 시트 12개가 모두 위 모서리 20이다.
// (투표 참여자 시트 16, 회원가입 전공 선택 18, 프로필 수정 시트 22였던 것을 맞췄다.)
test("아래에서 올라오는 시트의 위 모서리는 모두 20이다", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (path.endsWith(".tsx")) files.push(path);
    }
  };
  walk("app");
  walk("components");
  let checked = 0;
  for (const path of files) {
    if (path.replace(/\\/g, "/").includes("/admin")) continue;
    const source = readFileSync(path, "utf8");
    for (const match of source.matchAll(/borderTop(?:Left|Right)Radius: (\d+)/g)) {
      checked += 1;
      assert.equal(match[1], "20", `${path}의 시트 위 모서리가 ${match[1]}이다`);
    }
  }
  assert.ok(checked >= 10);
});

// 피그마 수정 요청 3번(2026-12-08 반영): 시트 제목은 모두 17 Medium(줄 높이 20), 시트 위에서 39.
test("시트 제목은 17 Medium이고 시트 위에서 39에 놓인다", () => {
  const D = "app/(tabs)/(home,notices,community,participation,council)";
  const selection = readFileSync("components/SelectionSheet.tsx", "utf8");
  assert.match(selection, /sheetTitle: \{\s+color: COLORS\.text,\s+fontSize: 17,\s+fontWeight: "500",\s+lineHeight: 20,/);
  assert.match(selection, /paddingTop: 12,[\s\S]*sheetHandle: \{[\s\S]*height: 4,[\s\S]*marginBottom: 23,/);
  const register = readFileSync("app/auth/register.tsx", "utf8");
  assert.match(register, /modalHandle: \{[^}]*height: 4,[^}]*marginBottom: 23 \}/);
  assert.match(register, /modalTitle: \{ color: COLORS\.text, fontSize: 17, fontWeight: "500", lineHeight: 20,/);
  const profile = readFileSync(`${D}/settings/profile.tsx`, "utf8");
  assert.match(profile, /modalHandle: \{[\s\S]*?height: 4,[\s\S]*?marginBottom: 23,\s+\},\s+modalTitle: \{\s+color: COLORS\.text,\s+fontSize: 17,\s+fontWeight: "500",\s+lineHeight: 20,/);
  const report = readFileSync(`${D}/board/post/[postId].tsx`, "utf8");
  assert.match(report, /reportSheetTitle: \{\s+color: COLORS\.text,\s+fontSize: 17,\s+fontWeight: "500",\s+lineHeight: 20,\s+marginTop: 7,/);
  const privacy = readFileSync("components/PrivacyConsentSheet.tsx", "utf8");
  assert.match(privacy, /handleWrap: \{ height: 35, alignItems: "center", paddingTop: 12 \}/);
  assert.match(privacy, /title: \{ height: 36, paddingTop: 4,[^}]*fontSize: 17, lineHeight: 20, fontWeight: "500" \}/);
  const poll = readFileSync("components/NoticePollCard.tsx", "utf8");
  assert.match(poll, /handleButton: \{height: 35, paddingTop: 12, alignItems: "center"\}/);
  assert.match(poll, /sheetTitle: \{fontSize: 17, lineHeight: 20, fontWeight: "500", color: "#15171C", paddingTop: 4, paddingBottom: 12\}/);
});
