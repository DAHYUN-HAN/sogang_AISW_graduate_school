import assert from "node:assert/strict";
import test from "node:test";
import { adminEventNoticeChange, adminScheduleEvents, adminSchedulePage, emptyEvent, eventSchema, updateAdminEventDateTime } from "../utils/adminEventForm";

test("시간만 바꾸면 날짜를 만들지 않고 날짜를 선택하면 기본 시간을 넣는다", () => {
  assert.equal(updateAdminEventDateTime("", "time", "09:15", "09:00"), "");
  assert.equal(updateAdminEventDateTime("", "date", "2026-12-02", "09:00"), "2026-12-02T09:00");
  assert.equal(updateAdminEventDateTime("2026-12-02T09:00", "time", "09:15", "09:00"), "2026-12-02T09:15");
  assert.equal(updateAdminEventDateTime("2026-12-02T09:15", "date", "", "09:00"), "");
});

test("필수 항목과 시간 범위 오류를 해당 입력에 표시할 수 있다", () => {
  const blank = eventSchema.safeParse({ ...emptyEvent, title: "   " });
  assert.equal(blank.success, false);
  assert.deepEqual(blank.error?.issues.map(({ path }) => path[0]), ["title", "start_at"]);
  const reversed = eventSchema.safeParse({
    ...emptyEvent, title: "학사 일정", start_at: "2026-12-02T09:15", end_at: "2026-12-02T09:00",
  });
  assert.equal(reversed.success, false);
  assert.deepEqual(reversed.error?.issues.map(({ path }) => path[0]), ["end_at"]);
  assert.equal(eventSchema.parse({ ...emptyEvent, title: " 일정 ", start_at: "2026-12-02T09:15" }).title, "일정");
});

test("공지 편집 시 기존 연결 유지는 생략하고, 해제는 null로 명확히 전달한다", () => {
  assert.deepEqual(adminEventNoticeChange(15, 15), {});
  assert.deepEqual(adminEventNoticeChange(26, 15), { notice_post_id: 26 });
  assert.deepEqual(adminEventNoticeChange(null, 15), { notice_post_id: null });
});

test("일정 폼은 제목, 분류, 일시 및 연결 공지만 저장한다", () => {
  const form = {
    title: "동계 특강", category: "event", start_at: "2026-12-02T09:00", end_at: "2026-12-02T10:00", notice_post_id: 15,
  };
  assert.deepEqual(eventSchema.parse({ ...form, location: "구 장소", description: "구 설명" }), form);
});

test("일정 검색은 제목에서만 공백과 대소문자를 무시하고 검색한다", () => {
  const start_at = "2026-12-02T00:00:00Z";
  const event = { id: 1, title: "AI 특강", category: "event", start_at, created_at: start_at, updated_at: start_at };
  const legacyEvent = { ...event, location: "다산관", description: "겨울 강의" };
  const date = new Date(start_at);

  assert.deepEqual(adminScheduleEvents([legacyEvent], "upcoming", "  ai  ", date), [legacyEvent]);
  assert.deepEqual(adminScheduleEvents([legacyEvent], "upcoming", "다산관", date), []);
  assert.deepEqual(adminScheduleEvents([legacyEvent], "upcoming", "겨울 강의", date), []);
});

function scheduleEvent(id: number, day: number, title = "AI 특강") {
  const start_at = new Date(Date.UTC(2026, 11, day)).toISOString();
  return { id, title, category: "event", start_at, created_at: start_at, updated_at: start_at };
}

test("기간과 제목으로 필터링한 일정을 기존 정렬 순서대로 10개씩 표시한다", () => {
  const now = new Date("2026-12-02T00:00:00Z");
  const upcoming = Array.from({ length: 11 }, (_, index) => scheduleEvent(index + 1, index + 2));
  const events = [...upcoming, scheduleEvent(12, 1), scheduleEvent(13, 3, "개강")].reverse();

  const first = adminSchedulePage(events, "upcoming", "  ai  ", 1, now);
  assert.equal(first.totalPages, 2);
  assert.deepEqual(first.rows.map(({ id }) => id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const second = adminSchedulePage(events, "upcoming", "  ai  ", 2, now);
  assert.equal(second.page, 2);
  assert.deepEqual(second.rows.map(({ id }) => id), [11]);
});

test("마지막 페이지의 유일한 일정을 삭제하면 새 마지막 페이지를 표시한다", () => {
  const events = Array.from({ length: 21 }, (_, index) => scheduleEvent(index + 1, index + 1));
  const before = adminSchedulePage(events, "all", "", 3);
  assert.deepEqual(before.rows.map(({ id }) => id), [1]);

  const after = adminSchedulePage(events.slice(1), "all", "", before.page);
  assert.equal(after.page, 2);
  assert.equal(after.totalPages, 2);
  assert.deepEqual(after.rows.map(({ id }) => id), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
});

test("검색 결과가 없으면 행과 이동 가능한 페이지가 없다", () => {
  const event = scheduleEvent(1, 1);
  assert.deepEqual(adminSchedulePage([event], "all", "개강", 2), { rows: [], page: 1, totalPages: 0 });
});
