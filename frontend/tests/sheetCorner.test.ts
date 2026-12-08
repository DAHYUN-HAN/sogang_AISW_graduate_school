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

// 피그마 수정 요청 4번(2026-12-08 반영): 시트 목록은 줄 50 + 구분선 1 = 간격 51, 마지막 줄은 구분선 없이 50.
test("시트 목록 줄 간격은 51이고 마지막 줄에는 구분선이 없다", () => {
  const D = "app/(tabs)/(home,notices,community,participation,council)";
  const rows: [string, string, string][] = [
    ["components/SelectionSheet.tsx", "sheetOption", "sheetOptionLast"],
    ["app/auth/register.tsx", "modalOption", "modalOptionLast"],
    [`${D}/settings/profile.tsx`, "modalOption", "modalOptionLast"],
    [`${D}/board/post/[postId].tsx`, "reportReasonItem", "reportReasonItemLast"],
    [`${D}/board/post/[postId].tsx`, "sheetMenuItem", "sheetMenuItemLast"],
  ];
  for (const [path, row, last] of rows) {
    const source = readFileSync(path, "utf8");
    assert.match(source, new RegExp(`  ${row}: \\{[^}]*minHeight: 51,[^}]*borderBottomWidth: 1,`), `${path} ${row}`);
    assert.match(source, new RegExp(`  ${last}: \\{\\s*minHeight: 50,\\s*borderBottomWidth: 0`), `${path} ${last}`);
  }
  assert.match(readFileSync("app/auth/register.tsx", "utf8"), /index === majorOptions\.length - 1 \? styles\.modalOptionLast : null/);
  assert.match(readFileSync(`${D}/settings/profile.tsx`, "utf8"), /index === majorOptions\.length - 1 \? styles\.modalOptionLast : null/);
});

// 피그마 시트 손잡이 수정(2026-12-08): 손잡이 36×4 #C7CCD4, 목록 구분선·탭 밑줄 #E1E4E9. 값은 utils/sheetColors.ts 한 곳.
test("시트 손잡이·구분선 색은 SHEET_COLORS 한 곳에서 가져온다", () => {
  const D = "app/(tabs)/(home,notices,community,participation,council)";
  assert.match(readFileSync("utils/sheetColors.ts", "utf8"), /handle: "#C7CCD4",\s+divider: "#E1E4E9",/);
  const files = ["components/SelectionSheet.tsx", "components/NoticePollCard.tsx", "components/PrivacyConsentSheet.tsx", "app/auth/register.tsx", `${D}/settings/profile.tsx`, `${D}/board/post/[postId].tsx`];
  for (const path of files) {
    const source = readFileSync(path, "utf8");
    assert.match(source, /SHEET_COLORS\.handle/, `${path} 손잡이`);
    assert.doesNotMatch(source, /#D1D6DB/, `${path}에 옛 손잡이 색이 남았다`);
    assert.doesNotMatch(source, /width: 42,\s+height: 4,/, `${path}에 옛 손잡이 폭이 남았다`);
  }
  for (const path of files.filter((path) => !path.includes("PrivacyConsent"))) {
    assert.match(readFileSync(path, "utf8"), /SHEET_COLORS\.divider/, `${path} 구분선`);
  }
});
