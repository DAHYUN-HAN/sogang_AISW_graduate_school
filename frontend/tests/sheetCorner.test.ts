import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

// 바닥 시트 통일(2026-12-08 피그마 수정 요청 2~5번, 2026-12-09 사용자 결정).
// 겉틀은 components/BottomSheet.tsx, 목록 한 줄은 components/SheetRow.tsx, 색은 utils/sheetColors.ts 한 곳에서 정한다.
const D = "app/(tabs)/(home,notices,community,participation,council)";
const sheet = readFileSync("components/BottomSheet.tsx", "utf8");
const row = readFileSync("components/SheetRow.tsx", "utf8");

function sourceFiles() {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (path.endsWith(".tsx")) files.push(path.replace(/\\/g, "/"));
    }
  };
  walk("app");
  walk("components");
  // 관리자 웹 화면은 다른 담당자 몫이라 뺀다.
  return files.filter((path) => !path.includes("/admin"));
}

test("겉틀: 모서리 20, 손잡이 36×4(위 12), 내용은 위에서 39, 제목 17 Medium(줄 높이 20)", () => {
  assert.match(sheet, /borderTopLeftRadius: 20,\s+borderTopRightRadius: 20,/);
  assert.match(sheet, /paddingHorizontal: 20,\s+paddingTop: 12,/);
  assert.match(sheet, /handle: \{\s+width: 36,\s+height: 4,[\s\S]*?backgroundColor: SHEET_COLORS\.handle,\s+marginBottom: 23,/);
  assert.match(sheet, /title: \{\s+color: "#15171C",\s+fontSize: 17,\s+fontWeight: "500",\s+lineHeight: 20,/);
});

test("겉틀: 별도 창으로 탭 바·시스템 바까지 덮고 밀려 올라오며, 맨 아래 여백은 24(홈 막대 영역이 더 높으면 그만큼)", () => {
  assert.match(sheet, /<Modal animationType="slide" transparent statusBarTranslucent navigationBarTranslucent visible=\{visible\} onRequestClose=\{onClose\}>/);
  assert.match(sheet, /export const SHEET_BOTTOM_PADDING = 24;/);
  assert.match(sheet, /: Math\.max\(insets\.bottom, SHEET_BOTTOM_PADDING\);/);
  assert.match(sheet, /\? SHEET_BOTTOM_PADDING \+ \(Platform\.OS === "android" \? insets\.bottom : 0\)/);
  // 별도 창은 키보드가 올라와도 줄어들지 않아, 신고 '기타' 입력 칸·제출 버튼이 가려졌다(2026-12-09 에뮬레이터 확인).
  assert.match(sheet, /Keyboard\.addListener\(showEvent, \(event\) => setHeight\(event\.endCoordinates\.height\)\)/);
  assert.match(sheet, /Keyboard\.addListener\(hideEvent, \(\) => setHeight\(0\)\)/);
  assert.match(sheet, /marginBottom: keyboardHeight/);
});

test("겉틀: 휴대폰에서는 화면 폭 전체, PC 웹에서만 폭 405", () => {
  assert.match(sheet, /width: "100%",\s+maxWidth: Platform\.OS === "web" \? WEB_MAX_WIDTH : undefined,/);
  assert.match(sheet, /const WEB_MAX_WIDTH = 405;/);
});

test("앱의 바닥 시트는 모두 겉틀 BottomSheet를 쓰고 따로 Modal·손잡이·위 모서리를 만들지 않는다", () => {
  for (const path of sourceFiles()) {
    if (path.endsWith("components/BottomSheet.tsx")) continue;
    const source = readFileSync(path, "utf8");
    assert.doesNotMatch(source, /borderTop(?:Left|Right)Radius/, `${path}가 시트 모서리를 따로 그린다`);
    assert.doesNotMatch(source, /SHEET_COLORS\.handle/, `${path}가 손잡이를 따로 그린다`);
  }
  for (const path of ["components/SelectionSheet.tsx", "components/NoticePollCard.tsx", "components/PrivacyConsentSheet.tsx", `${D}/board/post/[postId].tsx`]) {
    assert.match(readFileSync(path, "utf8"), /<BottomSheet/, `${path}`);
  }
  // 회원가입 전공, 프로필 전공·사진 변경은 피그마에서 고르기 시트와 같은 틀이라 SelectionSheet를 그대로 쓴다.
  assert.match(readFileSync("app/auth/register.tsx", "utf8"), /<SelectionSheet\s+visible=\{majorModalVisible\}\s+title="전공 선택"/);
  const profile = readFileSync(`${D}/settings/profile.tsx`, "utf8");
  assert.match(profile, /<SelectionSheet\s+visible=\{majorModalVisible\}\s+title="전공 선택"/);
  assert.match(profile, /<SelectionSheet\s+visible=\{photoSheetVisible\}\s+title="프로필 사진 변경"/);
  assert.doesNotMatch(profile, /<Modal/);
});

test("목록 한 줄: 줄 50 + 구분선 1 = 51, 마지막 줄은 구분선 없이 50, 글자 15 Regular", () => {
  assert.match(row, /row: \{\s+minHeight: 51,[\s\S]*?borderBottomWidth: 1,\s+borderBottomColor: SHEET_COLORS\.divider,/);
  assert.match(row, /last: \{\s+minHeight: 50,\s+borderBottomWidth: 0,/);
  assert.match(row, /label: \{\s+flex: 1,\s+color: "#15171C",\s+fontSize: 15,\s+fontWeight: "400",/);
  // 고르기 시트·신고 사유·⋮ 메뉴가 같은 줄을 쓴다(5번: 신고 사유 14 → 15).
  assert.match(readFileSync("components/SelectionSheet.tsx", "utf8"), /<SheetRow/);
  const detail = readFileSync(`${D}/board/post/[postId].tsx`, "utf8");
  assert.equal(detail.match(/<SheetRow/g)?.length, 5);
  assert.doesNotMatch(detail, /reportReasonText:/);
});

test("시트 손잡이·구분선 색은 SHEET_COLORS 한 곳에서 정한다", () => {
  assert.match(readFileSync("utils/sheetColors.ts", "utf8"), /handle: "#C7CCD4",\s+divider: "#E1E4E9",/);
  assert.match(readFileSync("components/NoticePollCard.tsx", "utf8"), /tabLine: \{height: 1, backgroundColor: SHEET_COLORS\.divider\}/);
});

test("⋮ 메뉴에서 신고로 넘어갈 때는 같은 시트에서 내용만 바뀐다(다시 밀려 올라오지 않음)", () => {
  const detail = readFileSync(`${D}/board/post/[postId].tsx`, "utf8");
  assert.match(detail, /<BottomSheet\s+visible=\{showPostMenu \|\| Boolean\(reportTarget\)\}\s+onClose=\{closePostSheet\}/);
  assert.match(detail, /title=\{reportTarget \? "신고하기" : undefined\}\s+titleGap=\{4\}/);
  assert.match(detail, /setShowPostMenu\(false\);\s+startReport\(\{ type: "post", id: post\.id, label: "게시글" \}\);/);
});
