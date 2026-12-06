import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { Controller, type Control, type FieldErrors } from "react-hook-form";
import { View } from "react-native";
import type { Board, EventItem } from "../../types";
import { adminSchedulePage, updateAdminEventDateTime, type AdminSchedulePeriod, type EventForm } from "../../utils/adminEventForm";
import { formatBoardDateTime } from "../../utils/dateFormat";
import { EVENT_CATEGORY_OPTIONS, eventCategoryLabel, eventDisplayCategory } from "../../utils/eventCategoryPresentation";
import { AdminBoardContentQueryState } from "./AdminBoardContentPanel";
import { ActionButton, Chip, COLORS, Panel, RADIUS } from "./AdminControls";
import AdminScheduleNoticePicker from "./AdminScheduleNoticePicker";

const inputStyle: CSSProperties = {
  background: "#fff", border: `1px solid ${COLORS.border}`, borderRadius: RADIUS.button,
  boxSizing: "border-box", color: COLORS.text, fontFamily: "inherit", fontSize: 14,
  minHeight: 44, minWidth: 0, padding: "8px 12px", width: "100%",
};
const gridStyle: CSSProperties = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 240px),1fr))" };
const labelStyle: CSSProperties = { display: "block", color: COLORS.text, fontSize: 14, fontWeight: 600, marginBottom: 6 };
const errorStyle: CSSProperties = { color: COLORS.error, fontSize: 13, marginTop: 6 };
const scheduleFont = '"Pretendard-Regular", system-ui, sans-serif';

const periods: readonly { key: AdminSchedulePeriod; label: string }[] = [
  { key: "upcoming", label: "예정" }, { key: "past", label: "지난 일정" }, { key: "all", label: "전체" },
];

function ScheduleDateTime({ name, label, value, onChange, disabled, error }: {
  name: "start_at" | "end_at";
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  error?: string;
}) {
  const [date = "", time = ""] = value.split("T");
  const optional = name === "end_at";
  const fallbackTime = optional ? "11:00" : "09:00";
  const update = (part: "date" | "time", next: string) => onChange(updateAdminEventDateTime(value, part, next, fallbackTime));
  return <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }} disabled={disabled}>
    <legend style={labelStyle}>{label}{optional ? " (선택)" : " (필수)"}</legend>
    <div style={{ display: "grid", gap: 8, gridTemplateColumns: "minmax(0, 3fr) minmax(0, 2fr)" }}>
      <input id={`schedule-${name}`} aria-label={`${label} 날짜`} aria-required={!optional}
        aria-invalid={!!error} aria-describedby={error ? `schedule-${name}-error` : undefined}
        type="date" value={date} onChange={(event) => update("date", event.target.value)} style={inputStyle} />
      <input aria-label={`${label} 시간`} aria-invalid={!!error} aria-describedby={error ? `schedule-${name}-error` : undefined}
        type="time" step={60} value={time}
        disabled={!date} onChange={(event) => update("time", event.target.value)} style={inputStyle} />
    </div>
    {error ? <div id={`schedule-${name}-error`} role="alert" style={errorStyle}>{error}</div> : null}
    {optional && date ? <button type="button" onClick={() => onChange("")}
      style={{ background: "none", border: 0, color: COLORS.primary, fontFamily: "inherit", marginTop: 8, padding: 0, cursor: "pointer" }}>
      종료일시 지우기
    </button> : null}
  </fieldset>;
}

type ScheduleEditorProps = {
  control: Control<EventForm>;
  errors: FieldErrors<EventForm>;
  boards: Board[];
  editing: boolean;
  ready: boolean;
  error: boolean;
  missing: boolean;
  saving: boolean;
  unavailableNoticeId: number | null;
  onRetry: () => void;
  onClose: () => void;
  onSave: () => void;
};

export function ScheduleEditor({ control, errors, boards, editing, ready, error, missing, saving, unavailableNoticeId, onRetry, onClose, onSave }: ScheduleEditorProps) {
  return <Panel><div style={{ display: "grid", gap: 20, fontFamily: scheduleFont }}>
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
      <h2 style={{ color: COLORS.text, fontSize: 20, margin: 0 }}>{editing ? "일정 수정" : "새 일정"}</h2>
      <ActionButton label="목록으로" tone="outline" disabled={saving} onPress={onClose} />
    </View>
    {!ready ? (missing
      ? <div role="alert" style={errorStyle}>일정을 찾을 수 없습니다. 목록에서 다른 일정을 선택하세요.</div>
      : <AdminBoardContentQueryState isLoading={!error} isError={error} isEmpty={false} emptyMessage="" onRetry={onRetry} />) : <>
      <Controller control={control} name="title" render={({ field }) => <div>
        <label htmlFor="schedule-title" style={labelStyle}>일정 제목 (필수)</label>
        <input id="schedule-title" aria-required="true" aria-invalid={!!errors.title}
          aria-describedby={errors.title ? "schedule-title-error" : undefined}
          value={field.value} maxLength={200} onChange={(event) => field.onChange(event.target.value)}
          disabled={saving} style={inputStyle} />
        {errors.title ? <div id="schedule-title-error" role="alert" style={errorStyle}>{errors.title.message}</div> : null}
      </div>} />
      <Controller control={control} name="category" render={({ field }) => <div>
        <label htmlFor="schedule-category" style={labelStyle}>일정 분류</label>
        <select id="schedule-category" value={eventDisplayCategory(field.value)} disabled={saving}
          onChange={(event) => field.onChange(event.target.value)} style={{ ...inputStyle, maxWidth: 260 }}>
          {EVENT_CATEGORY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>} />
      <div>
        <div style={{ color: COLORS.muted, fontSize: 13, marginBottom: 10 }}>일시는 한국시간(KST) 기준입니다.</div>
        <div style={gridStyle}>
          <Controller control={control} name="start_at" render={({ field }) => <ScheduleDateTime name="start_at" label="시작일시"
            value={field.value} onChange={field.onChange} disabled={saving} error={errors.start_at?.message} />} />
          <Controller control={control} name="end_at" render={({ field }) => <ScheduleDateTime name="end_at" label="종료일시"
            value={field.value ?? ""} onChange={field.onChange} disabled={saving} error={errors.end_at?.message} />} />
        </div>
      </div>
      <Controller control={control} name="notice_post_id" render={({ field }) => <div>
        <AdminScheduleNoticePicker value={field.value ?? null} onChange={field.onChange} boards={boards} disabled={saving}
          unavailable={field.value != null && field.value === unavailableNoticeId} />
        {errors.notice_post_id ? <div role="alert" style={errorStyle}>{errors.notice_post_id.message}</div> : null}
      </div>} />
      {errors.root?.message ? <div role="alert" style={errorStyle}>{errors.root.message}</div> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8 }}>
        <ActionButton label="취소" tone="outline" disabled={saving} onPress={onClose} />
        <ActionButton label={saving ? "저장 중…" : editing ? "일정 저장" : "일정 등록"} disabled={saving} onPress={onSave} />
      </View>
    </>}
  </div></Panel>;
}

export function ScheduleList({ events, loading, error, busy, feedback, onRetry, onCreate, onEdit, onDelete }: {
  events: EventItem[];
  loading: boolean;
  error: boolean;
  busy: boolean;
  feedback: string | null;
  onRetry: () => void;
  onCreate: () => void;
  onEdit: (event: EventItem) => void;
  onDelete: (event: EventItem) => void;
}) {
  const [period, setPeriod] = useState<AdminSchedulePeriod>("upcoming");
  const [search, setSearch] = useState("");
  const [requestedPage, setRequestedPage] = useState(1);
  const { rows, page, totalPages } = adminSchedulePage(events, period, search, requestedPage);
  const listReady = !loading && !error;
  const emptyMessage = search.trim() ? "검색 조건에 맞는 일정이 없습니다."
    : period === "upcoming" ? "예정된 일정이 없습니다." : period === "past" ? "지난 일정이 없습니다." : "등록된 일정이 없습니다.";

  useEffect(() => {
    if (listReady && page < requestedPage) setRequestedPage((current) => Math.min(current, page));
  }, [listReady, page, requestedPage]);

  return <Panel><div style={{ display: "grid", gap: 16, fontFamily: scheduleFont }}>
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <h2 style={{ color: COLORS.text, fontSize: 20, margin: 0 }}>일정 목록</h2>
      <ActionButton icon="add-outline" label="새 일정" disabled={busy} onPress={onCreate} />
    </View>
    {feedback ? <div role="status" style={{ color: COLORS.primary, fontSize: 14 }}>{feedback}</div> : null}
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {periods.map((option) => <Chip key={option.key} label={option.label} active={option.key === period} onPress={() => {
          setPeriod(option.key);
          setRequestedPage(1);
        }} />)}
      </View>
      <input aria-label="일정 검색" placeholder="일정 제목 검색" value={search} onChange={(event) => {
        setSearch(event.target.value);
        setRequestedPage(1);
      }}
        style={{ ...inputStyle, width: "auto", flex: "1 1 210px", maxWidth: "100%" }} />
    </View>
    <AdminBoardContentQueryState isLoading={loading} isError={error} isEmpty={!rows.length} emptyMessage={emptyMessage} onRetry={onRetry} />
    {listReady ? rows.map((event) => <article key={event.id}
      style={{ borderTop: `1px solid ${COLORS.border}`, paddingTop: 14, display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12 }}>
      <div style={{ minWidth: 0, overflowWrap: "anywhere", flex: "1 1 245px", color: COLORS.text }}>
        <h3 style={{ fontSize: 16, margin: "0 0 6px" }}>{event.title}</h3>
        <div style={{ color: COLORS.muted, fontSize: 13 }}>
          {formatBoardDateTime(event.start_at)}{event.end_at ? ` ~ ${formatBoardDateTime(event.end_at)}` : ""}
        </div>
        <div style={{ color: COLORS.muted, fontSize: 13, marginTop: 5 }}>
          {eventCategoryLabel(event.category)}{event.notice_post_id ? " · 공지 연결됨" : ""}
        </div>
      </div>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <ActionButton label="수정" tone="outline" disabled={busy} onPress={() => onEdit(event)} />
        <ActionButton label="삭제" tone="muted" disabled={busy} onPress={() => onDelete(event)} />
      </View>
    </article>) : null}
    {listReady && totalPages > 1 ? <nav aria-label="일정 목록 페이지"
      style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 14 }}>
      <ActionButton label="이전" tone="outline" disabled={page <= 1} onPress={() => setRequestedPage(page - 1)} />
      <span aria-live="polite" style={{ color: COLORS.muted, fontSize: 13 }}>{page} / {totalPages}</span>
      <ActionButton label="다음" tone="outline" disabled={page >= totalPages} onPress={() => setRequestedPage(page + 1)} />
    </nav> : null}
  </div></Panel>;
}
