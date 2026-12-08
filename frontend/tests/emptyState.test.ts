import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const D = "app/(tabs)/(home,notices,community,participation,council)";

// 피그마 Feedback/EmptyState(빈 화면 19개): 아이콘 32 · 제목 18/26 · 설명 13/18, 간격 8, 여백 24 → 높이 140.
test("빈 화면 공통 부품은 피그마 EmptyState 모양을 한 곳에서 정한다", () => {
  const source = readFileSync("components/EmptyState.tsx", "utf8");
  assert.match(source, /<EmptyCalendarIcon size=\{32\} \/>/);
  assert.match(source, /box: \{\s+flex: 1,\s+alignItems: "center",\s+justifyContent: "center",\s+gap: 8,\s+padding: 24,/);
  assert.match(source, /title: \{[\s\S]*fontSize: 18,[\s\S]*fontWeight: "500",[\s\S]*lineHeight: 26/);
  assert.match(source, /description: \{[\s\S]*fontSize: 13,[\s\S]*fontWeight: "400",[\s\S]*lineHeight: 18/);
});

// 빈 화면은 결과 영역 정가운데. 감싸는 목록의 위아래 여백이 남으면 가운데가 그만큼 어긋난다.
test("빈 목록은 위아래 여백 없이 공통 빈 화면을 가운데에 둔다", () => {
  const board = readFileSync(`${D}/board/[boardId].tsx`, "utf8");
  assert.match(board, /posts\.length === 0 \? styles\.feedEmptyContent : null/);
  assert.match(board, /feedEmptyContent: \{\s+flexGrow: 1,\s+paddingTop: 0,\s+paddingBottom: 0,/);
  assert.match(readFileSync(`${D}/notices.tsx`, "utf8"), /listContentEmpty: \{\s+flexGrow: 1,\s+paddingBottom: 0,/);
  assert.match(readFileSync(`${D}/notifications.tsx`, "utf8"), /emptyContent: \{\s+flexGrow: 1,\s+paddingBottom: 0,/);
  assert.match(readFileSync(`${D}/search.tsx`, "utf8"), /emptyContent: \{ flexGrow: 1, paddingBottom: 0 \}/);
  assert.match(readFileSync(`${D}/faq.tsx`, "utf8"), /contentEmpty: \{\s+paddingBottom: 0,/);
});

// 화면마다 빈 화면을 따로 그리면 여백·간격이 다시 갈라진다.
test("화면은 빈 화면 제목 스타일(18/26 #2C3038)을 직접 만들지 않는다", () => {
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
    const normalized = path.replace(/\\/g, "/");
    if (normalized.endsWith("components/EmptyState.tsx") || normalized.includes("/admin/")) continue;
    const source = readFileSync(path, "utf8");
    assert.doesNotMatch(source, /color: "#2C3038",\s+fontSize: 18,\s+fontWeight: "500",\s+lineHeight: 26/, `${path}가 빈 화면을 직접 그린다`);
  }
});
