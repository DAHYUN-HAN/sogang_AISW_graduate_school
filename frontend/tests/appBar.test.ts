import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const appBar = readFileSync("components/AppBar.tsx", "utf8");

// 피그마 수정 요청 11번(2026-12-08): 맨 위 제목은 모두 18 Medium, 뒤로가기는 모두 8×14 같은 자리.
// 기준 화면 MyPage/AccountSettings: 뒤로 22 상자 x16·y17, 제목 18, 오른쪽 아이콘은 x344에서 끝난다.
test("공통 상단 바는 왼쪽·가운데·오른쪽 규칙을 한 곳에서 정한다", () => {
  assert.match(appBar, /const SIDE_PADDING = 16;/);
  assert.match(appBar, /<BackIcon size=\{22\} color=\{TEXT\} \/>/);
  assert.match(appBar, /<CloseIcon size=\{20\} color=\{TEXT\} \/>/);
  assert.match(appBar, /title: \{[\s\S]*fontSize: 18,[\s\S]*fontWeight: "500",[\s\S]*lineHeight: 21/);
  // 제목은 양옆 아이콘 수와 상관없이 화면 정가운데(좌우 같은 여백의 절대 배치)에 둔다.
  assert.match(appBar, /titleWrap: \{[\s\S]*position: "absolute",[\s\S]*left: TITLE_SIDE_INSET,[\s\S]*right: TITLE_SIDE_INSET,/);
  // 아이콘 줄은 로그인 쪽 화면도 가운데 28(피그마 12/09: 화살표 모양 위 21). 제목만 auth에서 30.
  assert.match(appBar, /appBarFrame\(insets\.top, APP_BAR_CONTENT_CENTER\)/);
  assert.match(appBar, /const titleCenter = variant === "auth" \? AUTH_APP_BAR_CONTENT_CENTER : APP_BAR_CONTENT_CENTER;/);
});

// 화면마다 상단 바를 따로 그리면 위치가 다시 어긋난다. 검색 중 상단 바는 SearchAppBar 하나가 그린다.
test("화면은 상단 바를 직접 그리지 않고 AppBar를 쓴다", () => {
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
  for (const path of files) {
    if (path.replace(/\\/g, "/").endsWith("components/AppBar.tsx")) continue;
    const source = readFileSync(path, "utf8");
    assert.doesNotMatch(source, /appBarFrame\(/, `${path}가 상단 바를 직접 그린다`);
  }
});

// 피그마 검색 화면 7개(12/09): 상태 표시줄 아래 100, 검색 칸 44가 위에서 28, 화살표는 BackIcon 22 칸 x16, 검색 칸은 x48부터.
test("검색 상단 바는 피그마 검색 화면과 같은 자리에 그린다", () => {
  const source = readFileSync("components/SearchAppBar.tsx", "utf8");
  assert.match(source, /const HEIGHT = 100;/);
  assert.match(source, /const BAR_HEIGHT = 44;/);
  assert.match(source, /const BAR_TOP = 28;/);
  assert.match(source, /<BackIcon size=\{22\} color=\{TEXT\} \/>/);
  assert.match(source, /backButton: \{\s+width: 22,[\s\S]*?marginRight: 10,/);
  assert.match(source, /paddingHorizontal: 16,/);
});
