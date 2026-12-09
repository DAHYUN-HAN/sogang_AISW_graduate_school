import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// '마감' 칩(피그마 2026-12-09): 스터디 목록·상세, 투표 마감 배지 모두 바탕 #F0F0EE · 글자 #5B5B57 · 11 Regular.
// 투표 마감 배지만 Medium이었다가 피그마에서 Regular로 맞춰졌다.
const D = "app/(tabs)/(home,notices,community,participation,council)";

test("'마감' 칩 색은 한 곳(CLOSED_CHIP)에서 정한다", () => {
  assert.match(readFileSync("utils/closedChip.ts", "utf8"), /bg: "#F0F0EE",\s+fg: "#5B5B57",/);
  for (const path of ["components/NoticePollCard.tsx", "components/PostCard.tsx", `${D}/board/post/[postId].tsx`, `${D}/board/[boardId].tsx`]) {
    assert.match(readFileSync(path, "utf8"), /CLOSED_CHIP/, path);
  }
});

test("'마감' 칩 글자는 어디서나 11 Regular", () => {
  assert.match(
    readFileSync("components/NoticePollCard.tsx", "utf8"),
    /closedBadgeText: \{fontSize: 11, lineHeight: 13, fontWeight: "400", color: CLOSED_CHIP\.fg\}/,
  );
  // 목록 카드 칩 글자, 상세 화면 칩 글자(마감 포함).
  assert.match(readFileSync("components/PostCard.tsx", "utf8"), /pillText: \{\s+fontSize: 11,\s+fontWeight: "400",/);
  assert.match(readFileSync(`${D}/board/post/[postId].tsx`, "utf8"), /categoryText: \{\s+fontSize: 11,\s+fontWeight: "400",/);
});
