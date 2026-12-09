import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Figma Screen/Council/MutualAid-V2: 글마다 아래에 0.5 구분선이 하나씩 있다.
test("게시판 목록 글 칸은 흰 배경으로 앞 칸의 구분선을 덮지 않는다", () => {
  const source = readFileSync("components/PostCard.tsx", "utf8");
  const row = source.match(/\n  row: \{([\s\S]*?)\n  \},/)?.[1] ?? "";
  assert.match(row, /borderBottomWidth: 0\.5,/);
  assert.match(row, /borderBottomColor: "#E1E4E9",/);
  assert.doesNotMatch(row, /backgroundColor/);
});

test("일반 게시글 카드의 고정 배지를 제거하고 공지의 고정 표시를 유지한다", () => {
  const postCard = readFileSync("components/PostCard.tsx", "utf8");
  const noticeRow = readFileSync("components/NoticeRow.tsx", "utf8");
  assert.doesNotMatch(postCard, /post\.is_pinned|pinPill|>고정</);
  assert.match(noticeRow, /item\.isPinned\s*\?\s*<FontAwesome5 name="thumbtack"/);
});
