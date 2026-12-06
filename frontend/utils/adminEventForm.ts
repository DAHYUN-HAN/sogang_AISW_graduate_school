import { z } from "zod";
import type { EventItem } from "../types";
import { koreaDateTimeInputToUtcISOString, parseApiDate, utcApiDateTimeToKoreaInput } from "./dateFormat";

export const eventSchema = z.object({
  title: z.string().trim().min(1, "일정 제목을 입력하세요.").max(200, "일정 제목은 200자 이내로 입력하세요."),
  category: z.string().min(1, "일정 분류를 선택하세요."),
  start_at: z.string().min(1, "시작 날짜와 시간을 선택하세요."),
  end_at: z.string().optional(),
  notice_post_id: z.number().int().positive().nullable().optional(),
}).superRefine((values, context) => {
  const start = koreaDateTimeInputToUtcISOString(values.start_at);
  const end = values.end_at ? koreaDateTimeInputToUtcISOString(values.end_at) : null;
  if (values.start_at && !start) {
    context.addIssue({ code: "custom", path: ["start_at"], message: "시작 날짜와 시간을 확인하세요." });
  }
  if (values.end_at && !end) {
    context.addIssue({ code: "custom", path: ["end_at"], message: "종료 날짜와 시간을 확인하세요." });
  }
  if (start && end && end < start) {
    context.addIssue({ code: "custom", path: ["end_at"], message: "종료일시는 시작일시 이후여야 해요." });
  }
});

export type EventForm = z.infer<typeof eventSchema>;

export const emptyEvent: EventForm = {
  title: "",
  category: "event",
  start_at: "",
  end_at: "",
  notice_post_id: null,
};

export function updateAdminEventDateTime(value: string, part: "date" | "time", next: string, fallbackTime: string) {
  const [date, time] = value.split("T");
  if (part === "date") return next ? `${next}T${time || fallbackTime}` : "";
  return date ? `${date}T${next}` : "";
}

export function adminEventNoticeChange(value: number | null, previous: number | null) {
  return value === previous ? {} : { notice_post_id: value };
}

export type AdminSchedulePeriod = "upcoming" | "past" | "all";

export function adminScheduleEvents(events: EventItem[], period: AdminSchedulePeriod, search: string, now = new Date()) {
  const today = utcApiDateTimeToKoreaInput(now.toISOString()).slice(0, 10);
  const term = search.trim().toLowerCase();
  return events.filter((event) => {
    const end = utcApiDateTimeToKoreaInput(event.end_at ?? event.start_at).slice(0, 10);
    const isPast = end < today;
    return (period === "all" || isPast === (period === "past")) && event.title.toLowerCase().includes(term);
  }).sort((left, right) => {
    const order = (parseApiDate(left.start_at)?.getTime() ?? 0) - (parseApiDate(right.start_at)?.getTime() ?? 0);
    return period === "upcoming" ? order : -order;
  });
}

const ADMIN_SCHEDULE_PAGE_SIZE = 10;

export function adminSchedulePage(events: EventItem[], period: AdminSchedulePeriod, search: string, requestedPage: number, now?: Date) {
  const filtered = adminScheduleEvents(events, period, search, now);
  const totalPages = Math.ceil(filtered.length / ADMIN_SCHEDULE_PAGE_SIZE);
  const page = Math.min(Math.max(1, requestedPage), Math.max(1, totalPages));
  const start = (page - 1) * ADMIN_SCHEDULE_PAGE_SIZE;
  return { rows: filtered.slice(start, start + ADMIN_SCHEDULE_PAGE_SIZE), page, totalPages };
}

export function adminEventFormRouteTransition(input: {
  previousEditEventId: number | null;
  nextEditEventId: number | null;
}) {
  return {
    shouldResetForm: input.previousEditEventId !== null && input.nextEditEventId === null,
  };
}
