import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { adminApi } from "../../services/api";
import type { AdminPushHistoryFilter, AdminPushHistoryRow, AdminPushStatus } from "../../types";
import { adminPostPath } from "../../utils/adminNavigation";
import { PUSH_EVENT_LABELS, preparePushDateRange, pushReasonLabel, pushRecipientLabel, pushStatusLabel } from "../../utils/adminPush";
import { AppText as Text, AppTextInput as TextInput } from "../AppTypography";
import { ActionButton, Chip, formatDate, Panel } from "./AdminControls";
import { pushAdminStyles as styles, PushPager } from "./AdminPushControls";
import AdminTable from "./AdminTable";

const columns = [
  { label: "일시", width: 145 },
  { label: "접수 / 알림", flex: 1.9 },
  { label: "발송 주체", flex: 1 },
  { label: "결과", flex: 1.5 },
  { label: "상세", width: 100 },
];

function pushSender(row: AdminPushHistoryRow) {
  return row.event_type === "manual" ? row.actor_nickname || "관리자 계정 정보 없음" : "시스템 자동 발송";
}

function PushHistorySummary({ row }: { row: AdminPushHistoryRow }) {
  const { recipients, pending, accepted = 0, delivered, partial = 0, failed, skipped, unknown, removed = 0 } = row.counts;
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.label}>{pushStatusLabel(row.status)}</Text>
      {!!row.reason && <Text style={styles.muted}>{pushReasonLabel(row.reason)}</Text>}
      <Text style={styles.muted}>대상 {recipients}명 · 전달 {delivered}명 · 실패 {failed}명</Text>
      {accepted > 0 && <Text style={styles.muted}>FCM 접수 {accepted}명</Text>}
      {Boolean(pending || partial || skipped || unknown) && (
        <Text style={styles.muted}>진행 {pending} · 일부 {partial} · 미발송 {skipped} · 미확인 {unknown}</Text>
      )}
      {removed > 0 && <Text style={styles.muted}>삭제된 수신 계정 {removed}명</Text>}
    </View>
  );
}

export function PushHistoryDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: ["admin-push-history-detail", id, page],
    queryFn: () => adminApi.getPushHistoryDetail(id, { recipient_page: page, recipient_size: 50 }),
  });
  const row = history.data?.data;
  const postId = row?.post_id;

  return (
    <Panel>
      <View style={styles.group}>
        <View style={styles.row}>
          <Text style={styles.heading}>발송 상세 #{id}</Text>
          <ActionButton label="닫기" tone="outline" onPress={onClose} />
          <ActionButton label="결과 새로고침" tone="outline" disabled={history.isFetching} onPress={() => void history.refetch()} />
          {postId != null && (
            <ActionButton label="접수 건 열기" tone="outline" onPress={() => router.push(adminPostPath("detail", postId) as never)} />
          )}
        </View>
        {history.isPending && <ActivityIndicator accessibilityLabel="발송 상세 조회 중" />}
        {history.isError && <Text accessibilityRole="alert">발송 상세를 불러오지 못했습니다.</Text>}
        {row && (
          <>
            <Text style={styles.label}>{row.title}</Text>
            <Text>{row.body}</Text>
            <Text style={styles.muted}>{pushSender(row)} · {formatDate(row.created_at)}</Text>
            <PushHistorySummary row={row} />
            {!row.recipients.length && <Text style={styles.muted}>등록된 발송 대상이 없습니다.</Text>}
            {row.recipients.map((recipient, recipientIndex) => (
              <View key={recipient.user_id ?? `deleted-${recipientIndex}`} style={{ gap: 6 }}>
                <Text style={styles.label}>
                  {pushRecipientLabel(row.event_type, recipient.nickname, recipient.username)} · {pushStatusLabel(recipient.status)}
                </Text>
                {!!recipient.reason && <Text style={styles.muted}>{pushReasonLabel(recipient.reason)}</Text>}
                {recipient.deliveries.map((delivery, index) => (
                  <Text key={index} style={styles.muted}>
                    {delivery.platform === "ios" ? "iOS" : delivery.platform === "android" ? "Android" : "기기"}
                    {delivery.provider === "fcm" && delivery.status !== "accepted" ? " · FCM" : ""}
                    {" · "}{pushStatusLabel(delivery.status)}
                    {delivery.error_code ? ` · ${pushReasonLabel(delivery.error_code)}` : ""}
                    {delivery.checked_at ? ` · 확인 ${formatDate(delivery.checked_at)}` : ""}
                  </Text>
                ))}
              </View>
            ))}
            <PushPager page={page} total={row.recipient_pagination?.total_pages ?? 1} busy={history.isFetching} onChange={setPage} />
          </>
        )}
      </View>
    </Panel>
  );
}

const events = [
  ["intake", "신규 접수 전체"], ["mutual_aid_intake", "상조회 접수"], ["suggestion_intake", "건의 접수"],
  ["mutual_aid_result", "상조회 결과"], ["suggestion_result", "건의 답변"], ["manual", "단체 발송"],
] as const;
const statuses: readonly AdminPushStatus[] = ["pending", "accepted", "delivered", "partial", "failed", "skipped", "unknown"];

export default function AdminPushHistory() {
  const [page, setPage] = useState(1);
  const [eventType, setEventType] = useState<NonNullable<AdminPushHistoryFilter["event_type"]>>("intake");
  const [status, setStatus] = useState<AdminPushStatus>();
  const [search, setSearch] = useState("");
  const [postId, setPostId] = useState<number>();
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [dates, setDates] = useState<Pick<AdminPushHistoryFilter, "from_date" | "to_date">>({});
  const [filterError, setFilterError] = useState("");
  const [selected, setSelected] = useState<number>();
  const filters: AdminPushHistoryFilter = { page, size: 20, event_type: eventType, status, post_id: postId, ...dates };
  const history = useQuery({
    queryKey: ["admin-push-history", filters],
    queryFn: () => adminApi.getPushHistory(filters),
  });
  const rows = history.data?.data ?? [];
  const applyFilters = () => {
    const range = preparePushDateRange(fromDate, toDate);
    if (!range) {
      setFilterError("기간을 YYYY-MM-DD 형식으로 입력하고 시작일과 종료일을 확인해 주세요.");
      return;
    }
    setFilterError("");
    setDates(range);
    const id = Number(search);
    setPostId(Number.isSafeInteger(id) && id > 0 ? id : undefined);
    setPage(1);
    setSelected(undefined);
  };

  return (
    <View style={styles.group}>
      <View style={styles.row}>
        {events.map(([value, label]) => (
          <Chip key={value} label={label} active={eventType === value} onPress={() => {
            setEventType(value); setPage(1); setSelected(undefined);
            if (value === "manual") { setSearch(""); setPostId(undefined); }
          }} />
        ))}
      </View>
      <View style={styles.row}>
        <Chip label="모든 결과" active={status === undefined} onPress={() => { setStatus(undefined); setPage(1); setSelected(undefined); }} />
        {statuses.map((value) => (
          <Chip key={value} label={pushStatusLabel(value)} active={status === value}
            onPress={() => { setStatus(value); setPage(1); setSelected(undefined); }} />
        ))}
      </View>
      <View style={styles.row}>
        {eventType !== "manual" && <>
          <TextInput accessibilityLabel="접수 번호" value={search} keyboardType="numeric" placeholder="접수 번호"
            style={[styles.input, { minWidth: 140 }]} onChangeText={(value) => setSearch(value.replace(/\D/g, "").slice(0, 12))}
            onSubmitEditing={applyFilters} />
        </>}
        <TextInput accessibilityLabel="발송 시작일, 한국 시간" value={fromDate} maxLength={10} placeholder="시작일 YYYY-MM-DD"
          style={[styles.input, { minWidth: 160 }]} onChangeText={setFromDate} onSubmitEditing={applyFilters} />
        <TextInput accessibilityLabel="발송 종료일, 한국 시간" value={toDate} maxLength={10} placeholder="종료일 YYYY-MM-DD"
          style={[styles.input, { minWidth: 160 }]} onChangeText={setToDate} onSubmitEditing={applyFilters} />
        <ActionButton label="필터 적용" tone="outline" onPress={applyFilters} />
        <ActionButton label="목록 새로고침" tone="outline" disabled={history.isFetching} onPress={() => void history.refetch()} />
        <Text style={styles.muted}>총 {history.data?.pagination?.total ?? rows.length}건</Text>
      </View>
      {!!filterError && <Text accessibilityRole="alert">{filterError}</Text>}
      {history.isPending && <ActivityIndicator accessibilityLabel="앱 푸시 이력 조회 중" />}
      {history.isError && <Text accessibilityRole="alert">앱 푸시 이력을 불러오지 못했습니다.</Text>}
      {selected !== undefined && <PushHistoryDetail key={selected} id={selected} onClose={() => setSelected(undefined)} />}
      <AdminTable
        columns={columns}
        rows={rows.map((row) => ({
          key: row.id,
          cells: [
            <Text key="date" style={styles.muted}>{formatDate(row.created_at)}</Text>,
            <View key="event" style={{ gap: 4 }}>
              <Text style={styles.label}>{PUSH_EVENT_LABELS[row.event_type]}</Text>
              <Text>{row.post_id == null ? row.title : `접수 #${row.post_id}`}</Text>
            </View>,
            <Text key="actor">{pushSender(row)}</Text>,
            <PushHistorySummary key="result" row={row} />,
            <ActionButton key="show" label={`#${row.id} 상세`} tone="outline" onPress={() => setSelected(row.id)} />,
          ],
        }))}
        emptyContent={history.isSuccess ? <Text style={styles.muted}>표시할 앱 푸시 기록이 없습니다.</Text> : undefined}
      />
      <PushPager page={page} total={history.data?.pagination?.total_pages ?? 1} busy={history.isFetching} onChange={setPage} />
    </View>
  );
}
