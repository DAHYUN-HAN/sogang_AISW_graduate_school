import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const D = "app/(tabs)/(home,notices,community,participation,council)";
const notices = readFileSync(`${D}/notices.tsx`, "utf8");
const feed = readFileSync("hooks/useNoticeFeed.ts", "utf8");

// 2026-12-08 사용자 결정: 공지 검색도 커뮤니티 게시판 검색처럼 같은 화면 안에서 열고 닫는다.
// 돋보기를 누르면 상단 바만 검색 바로 바뀌고, 칩·목록은 그대로이며 검색하면 같은 목록에 검색어를 붙인다.
test("공지 검색은 새 화면을 띄우지 않고 공지사항 화면 안에서 연다", () => {
  assert.equal(existsSync(`${D}/search.tsx`), false);
  assert.doesNotMatch(notices, /router\.push\("\/search/);
  assert.match(notices, /\{showSearch \? \(\s*<SearchAppBar\s+autoFocus\s+value=\{queryInput\}/);
  assert.match(notices, /onSubmit=\{\(\) => setQuery\(queryInput\.trim\(\)\)\}/);
});

test("공지 검색 결과는 같은 공지 목록 조회에 검색어를 붙여 받는다", () => {
  assert.match(notices, /const feed = useNoticeFeed\(selectedFilter, query\);/);
  assert.match(feed, /q: query \|\| undefined/);
  assert.match(notices, /query \? \(\s*<EmptyState title="검색 결과가 없어요" description="다른 검색어로 다시 시도해보세요" \/>/);
});

test("뒤로(<·안드로이드 뒤로·밀어서 뒤로)는 공지 검색부터 닫는다", () => {
  assert.match(notices, /<EdgeSwipeBack active=\{showSearch\} onBack=\{closeSearch\}/);
  assert.match(notices, /onBack=\{closeSearch\}\s+backLabel="검색 닫기"/);
  assert.match(notices, /if \(Platform\.OS !== "android" \|\| !showSearch \|\| !isFocused\) return undefined;[\s\S]*?closeSearch\(\);\s*return true;/);
  assert.match(notices, /const closeSearch = useCallback\(\(\) => \{\s*setShowSearch\(false\);\s*setQuery\(""\);\s*setQueryInput\(""\);/);
});
