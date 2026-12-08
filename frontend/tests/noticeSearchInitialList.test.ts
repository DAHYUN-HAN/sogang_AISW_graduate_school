import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const D = "app/(tabs)/(home,notices,community,participation,council)";
const search = readFileSync(`${D}/search.tsx`, "utf8");
const notices = readFileSync(`${D}/notices.tsx`, "utf8");

// 2026-12-08 사용자 결정: 커뮤니티·활동 인증 검색처럼 검색어를 넣기 전에는 원래 공지 목록을 보여 준다.
// (피그마 Notice/Search-Initial의 '검색어를 입력해주세요' 화면은 쓰지 않는다.)
test("공지 검색은 검색어를 넣기 전에 공지 목록을 보여 준다", () => {
  assert.match(search, /const feed = useNoticeFeed\(selectedNoticeFilter\);/);
  assert.match(search, /\{!hasSearched && !isLoading \? \(\s*<FlatList[\s\S]*?data=\{feed\.rows\}/);
  assert.doesNotMatch(search, /검색어를 입력해주세요/);
  assert.doesNotMatch(search, /!hasSearched && !isLoading \? <NoticeEmptyState \/>/);
});

test("공지 검색에서 검색어를 지우면 공지 목록으로 돌아간다", () => {
  assert.match(search, /onClear=\{clearSearch\}/);
  assert.match(search, /const clearSearch = \(\) => \{\s*setQuery\(""\);\s*setSearchedQuery\(""\);/);
});

test("공지사항 목록과 공지 검색은 같은 공지 글 목록 훅을 쓴다", () => {
  assert.match(notices, /const feed = useNoticeFeed\(selectedFilter\);/);
  assert.match(search, /import \{ useNoticeFeed, useNoticeFeedErrorOverlay \} from "..\/..\/..\/hooks\/useNoticeFeed";/);
});
