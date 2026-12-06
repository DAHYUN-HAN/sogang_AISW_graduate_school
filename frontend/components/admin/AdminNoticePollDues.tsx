import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";

import { AppText as Text } from "../AppTypography";
import { DUES_ADMIN_WEB_COLORS as colors, DuesAdminButton, duesApiErrorMessage } from "./DuesAdminPrimitives";
import { adminPollDuesApi } from "../../services/api";
import { matchesWebSessionPrincipal, useUserStore } from "../../stores/userStore";
import type { NoticePollBulkRosterPreview, NoticePollDuesPage, NoticePollDuesParticipant, NoticePollDuesReport, NoticePollDuesResponseSummary, NoticePollQuestion, NoticePollRosterCandidate } from "../../types";
import { pollOptionLabel } from "../../utils/noticePoll";
import { isAdminUser } from "../../utils/permissions";
import { formatCohortName } from "../../utils/userLabel";

const pageSize = 20;
const firstPages = { paid: 1, unpaid: 1, unmatched: 1 };
const groupLabels = { paid: "납부자", unpaid: "미납자", unmatched: "명부 확인 필요" };
const responseDuesColumns = [
  {key: "paid", label: "납부자"},
  {key: "unpaid", label: "미납자"},
  {key: "unmatched", label: "확인 필요"},
  {key: "total", label: "전체"},
] as const;
const workbookType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type DuesGroup = keyof NoticePollDuesReport;
type Props = { postId: number; question: NoticePollQuestion; userId: number; sessionGeneration: number };

function isCurrentAdmin(userId: number, sessionGeneration: number) {
  const session = useUserStore.getState();
  return session.isAuthenticated && session.userId === userId && session.sessionGeneration === sessionGeneration
    && isAdminUser(session.user) && matchesWebSessionPrincipal(userId, "admin");
}

function paymentLabel(scope: NoticePollDuesParticipant["payment_scope"], boardName: string | null) {
  if (scope === "ONCE") return boardName ? `1회 납부 · ${boardName}` : "1회 납부";
  return scope === "ALL" ? "전체 납부" : "";
}

function saveWorkbook(file: Blob, postId: number, questionId: number) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = `행사투표-${postId}-${questionId}-회비.xlsx`;
  try {
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}

export default function AdminNoticePollDues({postId, question, userId, sessionGeneration}: Props) {
  const {width} = useWindowDimensions();
  const wide = width >= 720;
  const client = useQueryClient();
  const [optionId, setOptionId] = useState<number | undefined>(() => question.kind === "text"
    ? (question.options.find(option => option.label.trim() === "참석")
      ?? question.options.find(option => option.label.trim().toLowerCase() === "yes"))?.id
    : undefined);
  const [pages, setPages] = useState(firstPages);
  const [checking, setChecking] = useState<NoticePollDuesParticipant | null>(null);
  const [bulkReview, setBulkReview] = useState<NoticePollBulkRosterPreview | null>(null);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const exportingRef = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const report = useQuery({
    queryKey: ["notice-poll-dues", userId, postId, sessionGeneration, question.id, "detail", optionId, pages],
    queryFn: ({signal}) => adminPollDuesApi.report(postId, question.id, sessionGeneration, {
      option_id: optionId,
      paid_page: pages.paid,
      unpaid_page: pages.unpaid,
      unmatched_page: pages.unmatched,
      size: pageSize,
    }, signal),
    retry: false,
    gcTime: 0,
    refetchInterval: checking || bulkReview ? false : 10_000,
  });
  const data = report.isError ? undefined : report.data?.data;
  const summary = useQuery({
    queryKey: ["notice-poll-dues", userId, postId, sessionGeneration, question.id, "response-summary"],
    queryFn: ({signal}) => adminPollDuesApi.responseSummary(postId, question.id, sessionGeneration, signal),
    retry: false,
    gcTime: 0,
    refetchInterval: checking || bulkReview ? false : 10_000,
  });
  const bulkCandidates = useQuery({
    queryKey: ["notice-poll-dues", userId, postId, sessionGeneration, question.id, "bulk-roster-candidates", optionId],
    queryFn: ({signal}) => adminPollDuesApi.bulkCandidates(postId, question.id, sessionGeneration, optionId, signal),
    enabled: !!data && !checking && !bulkReview,
    retry: false,
    gcTime: 0,
  });

  const download = async () => {
    if (exportingRef.current || !isCurrentAdmin(userId, sessionGeneration)) return;
    exportingRef.current = true;
    setExporting(true);
    setActionError("");
    try {
      const workbook = await adminPollDuesApi.export(postId, question.id, sessionGeneration, optionId);
      if (!mounted.current || !isCurrentAdmin(userId, sessionGeneration)) return;
      if (workbook.type !== workbookType || !workbook.size) throw new Error("Invalid workbook");
      saveWorkbook(workbook, postId, question.id);
    } catch (error) {
      if (mounted.current && isCurrentAdmin(userId, sessionGeneration)) {
        setActionError(duesApiErrorMessage(error, "엑셀 다운로드에 실패했습니다. 다시 시도해 주세요."));
      }
    } finally {
      exportingRef.current = false;
      if (mounted.current && isCurrentAdmin(userId, sessionGeneration)) setExporting(false);
    }
  };

  const changeFilter = (nextOption?: number) => {
    if (nextOption === optionId || exportingRef.current) return;
    setOptionId(nextOption);
    setPages(firstPages);
    setActionError("");
    setActionNotice("");
  };

  if (checking) {
    return <PollRosterVerification postId={postId} questionId={question.id} userId={userId} sessionGeneration={sessionGeneration}
      participant={checking} onBack={() => setChecking(null)} onSaved={() => {
        setPages(firstPages);
        void client.invalidateQueries({queryKey: ["notice-poll-dues", userId]});
        setChecking(null);
      }} onConflict={() => {
        void client.resetQueries({queryKey: ["notice-poll-dues", userId]});
        setChecking(null);
        setActionError("명부 연결이 변경됐습니다. 최신 목록에서 다시 확인해 주세요.");
      }} />;
  }

  const selectedOption = question.options.find(option => option.id === optionId);
  const scopeLabel = selectedOption ? pollOptionLabel(selectedOption.label, question.kind) : "전체 응답";
  if (bulkReview) {
    return <PollBulkRosterReview postId={postId} questionId={question.id} userId={userId} sessionGeneration={sessionGeneration}
      optionId={optionId} filterLabel={scopeLabel} preview={bulkReview} onBack={() => setBulkReview(null)} onSaved={count => {
        setPages(firstPages);
        void client.resetQueries({queryKey: ["notice-poll-dues", userId]});
        setBulkReview(null);
        setActionNotice(`${count}명을 명부와 연결했습니다.`);
      }} onConflict={() => {
        setPages(firstPages);
        void client.resetQueries({queryKey: ["notice-poll-dues", userId]});
        setBulkReview(null);
        setActionError("일괄 연결 후보가 변경됐습니다. 최신 후보를 다시 확인해 주세요.");
      }} />;
  }
  const candidatePreview = bulkCandidates.isError ? undefined : bulkCandidates.data?.data;
  const total = data ? data.paid.total + data.unpaid.total + data.unmatched.total : null;
  const renderGroup = (group: DuesGroup, groupData: NoticePollDuesPage) =>
    <DuesList group={group} data={groupData} page={pages[group]} onVerify={participant => {
      setActionError("");
      setActionNotice("");
      setChecking(participant);
    }}
      onPageChange={page => setPages(current => ({ ...current, [group]: page }))} kind={question.kind}
      sideBySide={wide && group !== "unmatched"} />;
  return <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
    <View style={styles.toolbar}>
      <View style={styles.toolbarText}>
        <Text accessibilityRole="header" style={styles.heading}>{question.title}</Text>
        <Text style={styles.summary}>현재 등록된 원우회비 기준</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="전체 응답"
        accessibilityState={{selected: optionId === undefined, disabled: exporting}}
        disabled={exporting} onPress={() => changeFilter()} style={[styles.chip, optionId === undefined && styles.chipSelected]}>
        <Text style={[styles.actionLabel, optionId === undefined && styles.chipLabelSelected]}>전체 응답</Text>
      </Pressable>
    </View>
    <AttendanceDuesSummary question={question} counts={summary.isError ? undefined : summary.data?.data} selectedOptionId={optionId}
      disabled={exporting} onSelect={changeFilter} />
    {summary.isError ? <View style={styles.feedback}>
      <Text accessibilityRole="alert" style={styles.error}>응답별 인원수를 불러오지 못했습니다.</Text>
      <DuesAdminButton label="인원수 다시 불러오기" tone="outline" disabled={summary.isFetching} onPress={() => void summary.refetch()} />
    </View> : null}
    <View style={styles.toolbar}>
      <View style={styles.toolbarText}>
        <Text accessibilityRole="header" style={styles.heading}>{scopeLabel} 명단{total === null ? "" : ` · ${total}명`}</Text>
        <Text style={styles.summary}>이 명단을 납부자·미납자·명부 확인 필요 시트로 저장합니다.</Text>
      </View>
      <DuesAdminButton label={exporting ? "다운로드 중…" : "엑셀 다운로드"} icon="download-outline"
        disabled={exporting || !data} onPress={() => void download()} />
    </View>
    {actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}
    {actionNotice ? <Text accessibilityLiveRegion="polite" style={styles.payment}>{actionNotice}</Text> : null}
    {data && candidatePreview?.items.length ? <View style={styles.actions}>
      <DuesAdminButton label={`일괄 연결 후보 ${candidatePreview.items.length}명`} tone="outline" disabled={exporting} onPress={() => {
        if (exportingRef.current || !isCurrentAdmin(userId, sessionGeneration)) return;
        setActionError("");
        setActionNotice("");
        setBulkReview(candidatePreview);
      }} />
    </View> : null}
    {report.isError ? <View style={styles.feedback}>
      <Text accessibilityRole="alert" style={styles.error}>
        {duesApiErrorMessage(report.error, "회비 현황을 불러오지 못했습니다.")}
      </Text>
      <DuesAdminButton label="다시 시도" tone="outline" disabled={report.isFetching} onPress={() => void report.refetch()} />
    </View> : data ? <>
      <View style={[styles.columns, wide && styles.columnsWide]}>
        {renderGroup("paid", data.paid)}
        {renderGroup("unpaid", data.unpaid)}
      </View>
      {data.unmatched.total > 0 ? renderGroup("unmatched", data.unmatched) : null}
    </> : <ActivityIndicator accessibilityLabel="회비 현황 불러오는 중" color={colors.primary} style={styles.loader} />}
  </ScrollView>;
}

function AttendanceDuesSummary({question, counts, selectedOptionId, disabled, onSelect}: {
  question: NoticePollQuestion;
  counts?: NoticePollDuesResponseSummary[];
  selectedOptionId?: number;
  disabled: boolean;
  onSelect: (id: number) => void;
}) {
  return <View style={styles.list}>
    <View style={[styles.summaryRow, styles.summaryHeader]}>
      <Text style={[styles.summaryAnswer, styles.summaryColumnHeading]}>응답</Text>
      {responseDuesColumns.map(column => <Text key={column.key} style={[styles.summaryColumn, styles.summaryColumnHeading]}>{column.label}</Text>)}
    </View>
    {question.options.map(option => {
      const label = pollOptionLabel(option.label, question.kind);
      const selected = option.id === selectedOptionId;
      const entry = counts?.find(item => item.option_id === option.id);
      const accessibleLabel = entry
        ? [label, ...responseDuesColumns.map(({key, label: name}) => `${name} ${entry[key]}명`)].join(", ")
        : label;
      return <Pressable key={option.id} accessibilityRole="button" accessibilityLabel={accessibleLabel}
        accessibilityState={{selected, disabled}} disabled={disabled} onPress={() => onSelect(option.id)}
        style={[styles.summaryRow, styles.summaryOption, selected && styles.summaryOptionSelected]}>
        <Text style={[styles.summaryAnswer, styles.actionLabel, selected && styles.chipLabelSelected]}>{label}</Text>
        {responseDuesColumns.map(column => <Text key={column.key} style={styles.summaryColumn}>{entry?.[column.key] ?? "—"}</Text>)}
      </Pressable>;
    })}
  </View>;
}

function DuesList({group, data, page, onPageChange, onVerify, kind, sideBySide}: {
  group: DuesGroup;
  data: NoticePollDuesPage;
  page: number;
  onPageChange: (page: number) => void;
  onVerify: (participant: NoticePollDuesParticipant) => void;
  kind: NoticePollQuestion["kind"];
  sideBySide: boolean;
}) {
  const label = groupLabels[group];
  const lastPage = Math.max(1, Math.ceil(data.total / pageSize));
  return <View style={[styles.list, sideBySide && styles.column]}>
    <View style={styles.listHeader}>
      <Text accessibilityRole="header" style={styles.groupHeading}>{label}</Text>
      <Text style={styles.count}>{data.total}명</Text>
    </View>
    {data.items.map(participant => {
      const name = formatCohortName(participant.cohort, participant.nickname);
      const detail = [participant.major, ...participant.answers.map(answer => pollOptionLabel(answer, kind)),
        participant.match_source === "automatic" ? "자동 대조" : null].filter(Boolean).join(" · ");
      const payment = paymentLabel(participant.payment_scope, participant.once_board_name);
      const action = group === "unmatched" ? "명부 확인" : "명부 변경";
      return <View key={participant.user_id} style={styles.row}>
        <View style={styles.rowContent}>
          <Text style={styles.personName}>{name}</Text>
          {detail ? <Text style={styles.summary}>{detail}</Text> : null}
          {payment ? <Text style={styles.payment}>{payment}</Text> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`${name} ${action}`} onPress={() => onVerify(participant)} style={styles.smallButton}>
          <Text style={styles.actionLabel}>{action}</Text>
        </Pressable>
      </View>;
    })}
    {!data.items.length ? <Text style={[styles.summary, styles.empty]}>{data.total ? "이 페이지에 표시할 응답자가 없습니다." : "해당 응답자가 없습니다."}</Text> : null}
    {lastPage > 1 || page > 1 ? <View style={styles.pagination}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} 이전 페이지`} disabled={page <= 1}
        onPress={() => onPageChange(Math.min(page - 1, lastPage))} style={[styles.smallButton, page <= 1 && styles.disabled]}>
        <Text style={styles.actionLabel}>이전</Text>
      </Pressable>
      <Text style={styles.summary}>{page} / {lastPage}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} 다음 페이지`} disabled={page >= lastPage}
        onPress={() => onPageChange(page + 1)} style={[styles.smallButton, page >= lastPage && styles.disabled]}>
        <Text style={styles.actionLabel}>다음</Text>
      </Pressable>
    </View> : null}
  </View>;
}

function PollBulkRosterReview({postId, questionId, userId, sessionGeneration, optionId, filterLabel, preview, onBack, onSaved, onConflict}: {
  postId: number;
  questionId: number;
  userId: number;
  sessionGeneration: number;
  optionId?: number;
  filterLabel: string;
  preview: NoticePollBulkRosterPreview;
  onBack: () => void;
  onSaved: (count: number) => void;
  onConflict: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const savingRef = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const confirm = async () => {
    if (!preview.items.length || savingRef.current || !isCurrentAdmin(userId, sessionGeneration)) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      const response = await adminPollDuesApi.linkBulkCandidates(postId, questionId, sessionGeneration, optionId, preview.snapshot);
      if (mounted.current && isCurrentAdmin(userId, sessionGeneration)) onSaved(response.data.linked_count);
    } catch (error) {
      if (mounted.current && isCurrentAdmin(userId, sessionGeneration)) {
        if (isAxiosError<{code?: string}>(error) && error.response?.data?.code === "POLL_BULK_CANDIDATES_CHANGED") onConflict();
        else setSaveError(duesApiErrorMessage(error, "일괄 연결을 저장하지 못했습니다. 다시 시도해 주세요."));
      }
    } finally {
      savingRef.current = false;
      if (mounted.current && isCurrentAdmin(userId, sessionGeneration)) setSaving(false);
    }
  };

  return <View style={styles.bulkReview}>
    <View style={styles.toolbar}>
      <View style={styles.toolbarText}>
        <Text accessibilityRole="header" style={styles.heading}>원우회비 일괄 연결</Text>
        <Text style={styles.summary}>{filterLabel} · 후보 {preview.items.length}명</Text>
      </View>
      <DuesAdminButton label="참여자 목록으로" tone="outline" disabled={saving} onPress={onBack} />
    </View>
    <Text style={styles.summary}>이름과 학교 이메일의 전체 학번이 원우 명부와 일치하고, 현재 납부 기록이 있는 응답자입니다. 명단을 확인한 뒤 연결해 주세요.</Text>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.reviewRows}>
      <View style={styles.list}>
        {preview.items.map(candidate => (
          <View key={candidate.user_id} style={styles.row}>
            <View style={styles.rowContent}>
              <Text style={styles.personName}>{formatCohortName(candidate.cohort, candidate.nickname)}</Text>
              <Text style={styles.summary}>{[candidate.major, candidate.student_number].filter(Boolean).join(" · ")}</Text>
              <Text style={styles.payment}>{paymentLabel(candidate.payment_scope, candidate.once_board_name)}</Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
    {saveError ? <Text accessibilityRole="alert" style={styles.error}>{saveError}</Text> : null}
    <View style={styles.actions}>
      <DuesAdminButton label={saving ? "연결 중…" : `${preview.items.length}명 연결`} disabled={saving}
        onPress={() => void confirm()} />
    </View>
  </View>;
}

function PollRosterVerification({postId, questionId, userId, sessionGeneration, participant, onBack, onSaved, onConflict}: {
  postId: number;
  questionId: number;
  userId: number;
  sessionGeneration: number;
  participant: NoticePollDuesParticipant;
  onBack: () => void;
  onSaved: () => void;
  onConflict: () => void;
}) {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<NoticePollRosterCandidate | "unlink" | null>(null);
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const candidates = useQuery({
    queryKey: ["notice-poll-dues-candidates", userId, sessionGeneration, postId, questionId, participant.user_id, search],
    queryFn: ({signal}) => adminPollDuesApi.candidates(postId, questionId, participant.user_id, sessionGeneration, search, signal),
    retry: false,
    gcTime: 0,
  });
  const searchRoster = () => {
    setSelection(null);
    setSaveError("");
    const query = input.trim();
    if (query === search) void candidates.refetch();
    else setSearch(query);
  };
  const save = async () => {
    if (!selection || savingRef.current || !isCurrentAdmin(userId, sessionGeneration)) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    try {
      await adminPollDuesApi.link(postId, questionId, participant.user_id, sessionGeneration,
        selection === "unlink" ? null : selection.id, participant.roster_member_id);
      if (mounted.current && isCurrentAdmin(userId, sessionGeneration)) onSaved();
    } catch (error) {
      if (mounted.current && isCurrentAdmin(userId, sessionGeneration)) {
        if (isAxiosError<{code?: string}>(error) && error.response?.data?.code === "POLL_ROSTER_LINK_CHANGED") onConflict();
        else setSaveError(duesApiErrorMessage(error, "명부 연결을 저장하지 못했습니다. 다시 시도해 주세요."));
      }
    } finally {
      savingRef.current = false;
      if (mounted.current && isCurrentAdmin(userId, sessionGeneration)) setSaving(false);
    }
  };
  const name = formatCohortName(participant.cohort, participant.nickname);
  const results = candidates.isError ? undefined : candidates.data?.data;
  return <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <View style={styles.toolbar}>
      <View style={styles.toolbarText}>
        <Text accessibilityRole="header" style={styles.heading}>{participant.payment_scope === null ? "명부 확인" : "명부 변경"}</Text>
        <Text style={styles.summary}>{[name, participant.major].filter(Boolean).join(" · ")}</Text>
      </View>
      <DuesAdminButton label="참여자 목록으로" tone="outline" disabled={saving} onPress={onBack} />
    </View>
    <Text style={styles.summary}>원우 명부에서 학번을 대조한 뒤 연결해 주세요. 확인한 연결은 다른 행사에도 적용됩니다.</Text>
    <View style={styles.search}>
      <TextInput autoFocus accessibilityLabel="명부 이름 또는 학번" placeholder="이름 또는 학번" placeholderTextColor={colors.muted}
        maxLength={100} editable={!saving} value={input} onChangeText={setInput} onSubmitEditing={searchRoster} style={styles.input} />
      <DuesAdminButton label="검색" tone="outline" disabled={saving} onPress={searchRoster} />
    </View>
    {candidates.isError ? <Text accessibilityRole="alert" style={styles.error}>
      {duesApiErrorMessage(candidates.error, "명부를 불러오지 못했습니다. 다시 검색해 주세요.")}
    </Text> : results ? <View style={styles.list}>
      {results.map(candidate => {
        const linked = candidate.id === participant.roster_member_id;
        const selected = selection !== "unlink" && selection?.id === candidate.id;
        return <Pressable key={candidate.id} accessibilityRole="button"
          accessibilityLabel={`${candidate.name} ${candidate.student_number}${linked ? " 현재 연결" : ""}`}
          accessibilityState={{selected, disabled: saving || linked}} disabled={saving || linked}
          onPress={() => {setSelection(candidate); setSaveError("");}} style={[styles.row, styles.candidate, selected && styles.chipSelected]}>
          <View style={styles.rowContent}>
            <Text style={styles.personName}>{candidate.name}</Text>
            <Text style={styles.summary}>{[candidate.major, candidate.student_number].filter(Boolean).join(" · ")}</Text>
          </View>
          <Text style={styles.actionLabel}>{linked ? "현재 연결" : selected ? "선택됨" : "선택"}</Text>
        </Pressable>;
      })}
      {!results.length ? <Text style={[styles.summary, styles.empty]}>명부 후보가 없습니다. 이름이나 학번을 검색해 주세요.</Text> : null}
    </View> : <ActivityIndicator accessibilityLabel="명부 불러오는 중" color={colors.primary} style={styles.loader} />}
    {participant.roster_member_id !== null && selection !== "unlink" ? <View style={styles.actions}>
      <DuesAdminButton label="연결 해제" tone="outline" disabled={saving} onPress={() => {setSelection("unlink"); setSaveError("");}} />
    </View> : null}
    {selection ? <View style={styles.confirmation}>
      <Text style={styles.personName}>
        {selection === "unlink" ? `${name}의 확정 연결을 해제할까요? 해제 후에는 명부를 자동으로 대조합니다.` : `${name} 계정을 명부의 ${selection.name}(${selection.student_number})과 연결할까요?`}
      </Text>
      {saveError ? <Text accessibilityRole="alert" style={styles.error}>{saveError}</Text> : null}
      <View style={styles.actions}>
        <DuesAdminButton label="취소" tone="outline" disabled={saving} onPress={() => {setSelection(null); setSaveError("");}} />
        <DuesAdminButton label={saving ? "저장 중…" : selection === "unlink" ? "해제 확인" : "연결 확인"}
          disabled={saving} onPress={() => void save()} />
      </View>
    </View> : null}
  </ScrollView>;
}

const styles = StyleSheet.create({
  scroll: {flexGrow: 0, flexShrink: 1},
  content: {gap: 12, paddingTop: 12, paddingBottom: 20},
  toolbar: {flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap"},
  toolbarText: {flexShrink: 1, gap: 3},
  heading: {color: colors.text, fontSize: 15, fontWeight: "700"},
  summary: {color: colors.muted, fontSize: 13, lineHeight: 19},
  chip: {minHeight: 36, maxWidth: "100%", justifyContent: "center", paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 6},
  chipSelected: {borderColor: colors.primary, backgroundColor: colors.primary50},
  chipLabelSelected: {color: colors.primary, fontWeight: "600"},
  columns: {gap: 12},
  columnsWide: {flexDirection: "row", alignItems: "flex-start"},
  column: {flex: 1, minWidth: 0},
  list: {borderRadius: 8, borderWidth: 1, borderColor: colors.border, overflow: "hidden"},
  listHeader: {flexDirection: "row", alignItems: "center", gap: 8, padding: 12, backgroundColor: colors.surfaceAlt},
  summaryRow: {flexDirection: "row", alignItems: "center", paddingHorizontal: 10, gap: 4},
  summaryHeader: {paddingVertical: 8, backgroundColor: colors.surfaceAlt},
  summaryOption: {minHeight: 42, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border},
  summaryOptionSelected: {backgroundColor: colors.primary50},
  summaryAnswer: {flex: 1.45, minWidth: 0},
  summaryColumn: {flex: 1, minWidth: 0, textAlign: "center", color: colors.text, fontSize: 13, fontVariant: ["tabular-nums"]},
  summaryColumnHeading: {color: colors.muted, fontSize: 12, fontWeight: "600"},
  bulkReview: {flexShrink: 1, gap: 12, paddingTop: 12, paddingBottom: 20},
  reviewRows: {paddingVertical: 1},
  groupHeading: {color: colors.text, fontSize: 14, fontWeight: "700"},
  count: {color: colors.muted, fontSize: 13},
  row: {flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10,
    paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border},
  rowContent: {flex: 1, minWidth: 0, gap: 2},
  personName: {color: colors.text, fontSize: 14, fontWeight: "600"},
  payment: {color: colors.primary, fontSize: 12, lineHeight: 18},
  actionLabel: {color: colors.text, fontSize: 13},
  smallButton: {minHeight: 36, justifyContent: "center", paddingHorizontal: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 6},
  disabled: {opacity: .45},
  empty: {padding: 12},
  pagination: {borderTopWidth: 1, borderColor: colors.border, padding: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8},
  feedback: {gap: 8, alignItems: "flex-start"},
  error: {color: colors.error, fontSize: 13, lineHeight: 19},
  loader: {marginVertical: 16},
  search: {flexDirection: "row", alignItems: "center", gap: 8},
  input: {flex: 1, minWidth: 0, height: 42, paddingHorizontal: 10, fontSize: 14, color: colors.text,
    borderWidth: 1, borderColor: colors.border, borderRadius: 6},
  candidate: {borderWidth: 1, margin: 4, borderRadius: 6, paddingVertical: 8, minHeight: 44},
  confirmation: {gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt, borderRadius: 6},
  actions: {flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8},
});
