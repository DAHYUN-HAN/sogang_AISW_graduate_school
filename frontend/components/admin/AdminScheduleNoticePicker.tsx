import { Ionicons } from "@expo/vector-icons";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { createElement, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText as Text, AppTextInput as TextInput } from "../AppTypography";
import { postApi } from "../../services/api";
import type { Board, PostListItem } from "../../types";
import { formatBoardDate } from "../../utils/dateFormat";
import { ActionButton, COLORS } from "./AdminControls";

type Props = {
  value: number | null;
  onChange: (id: number | null) => void;
  boards: Board[];
  disabled?: boolean;
  unavailable?: boolean;
};

export function adminScheduleNoticeQueryOptions({
  boardId, enabled = true, page = 1, postId, search,
}: { boardId?: number; enabled?: boolean; page?: number; postId?: number | null; search?: string }) {
  const params = {
    page,
    size: postId === undefined ? 10 : 1,
    board_id: boardId,
    post_id: postId ?? undefined,
    q: search?.trim() || undefined,
    // Exact administrator lookup also labels legacy links that members can no longer open.
    event_notice_eligible: postId === undefined ? true : undefined,
  };
  return queryOptions({
    queryKey: ["admin-posts", "schedule-notice", params],
    queryFn: () => postApi.getAdminPosts(params, { skipAppErrorOverlay: true }),
    enabled,
    retry: false,
  });
}

function noticeMetadata(post: PostListItem, boards: Board[]) {
  const boardName = post.board_name ?? boards.find((board) => board.id === post.board_id)?.name;
  return [boardName, formatBoardDate(post.created_at)].filter(Boolean).join(" · ");
}

export default function AdminScheduleNoticePicker({ value, onChange, boards, disabled, unavailable }: Props) {
  const [open, setOpen] = useState(false);
  const [boardId, setBoardId] = useState<number | undefined>();
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);

  const noticeBoards = boards.filter((board) => board.board_type === "notice" && board.is_active !== false
    && (board.read_permission === "guest" || board.read_permission === "user"));
  const notices = useQuery(adminScheduleNoticeQueryOptions({ boardId, search: appliedSearch, page, enabled: open && !disabled }));
  const configuredNotice = useQuery(adminScheduleNoticeQueryOptions({ postId: value, enabled: value !== null }));
  const selectedPost = value === null ? undefined : configuredNotice.data?.data[0]
    ?? notices.data?.data.find((post) => post.id === value);
  const missingNotice = unavailable || (configuredNotice.isSuccess && configuredNotice.data.data.length === 0);

  const total = notices.data?.pagination?.total ?? 0;
  const pages = notices.data?.pagination?.total_pages ?? 0;
  const applySearch = () => {
    setAppliedSearch(search.trim());
    setPage(1);
  };

  const selectNotice = (id: number | null) => {
    onChange(id);
    setOpen(false);
  };

  return (
    <View style={styles.picker}>
      <Text style={styles.title}>연결 공지 <Text style={styles.muted}>(선택)</Text></Text>
      <View style={styles.selection}>
        <Ionicons name={value === null ? "document-text-outline" : "link-outline"} size={20} color={COLORS.primary} />
        <View style={styles.selectionText}>
          <Text style={styles.title}>
            {value === null ? "연결된 공지가 없습니다." : selectedPost?.title ?? `연결 공지 #${value}`}
          </Text>
          {selectedPost ? <Text style={styles.muted}>{noticeMetadata(selectedPost, boards)}</Text> : null}
          {value !== null && missingNotice ? (
            <Text style={styles.muted}>현재 회원이 열 수 없는 공지입니다.</Text>
          ) : null}
          {value !== null && !missingNotice && configuredNotice.isError ? (
            <Text style={styles.muted}>연결 공지 정보를 불러오지 못했습니다.</Text>
          ) : null}
        </View>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open, disabled }} disabled={disabled}
            onPress={() => setOpen((current) => !current)} style={[styles.toggle, disabled && styles.disabled]}>
            <Text style={styles.title}>{open ? "공지 검색 닫기" : value === null ? "공지 선택" : "공지 변경"}</Text>
          </Pressable>
          {value !== null ? <ActionButton label="연결 해제" tone="outline" disabled={disabled} onPress={() => selectNotice(null)} /> : null}
        </View>
      </View>

      {open ? <View style={styles.searchPanel}>
        <View style={styles.actions}>
          {noticeBoards.length > 0 ? createElement("select", {
            "aria-label": "공지 게시판 필터",
            value: boardId ?? "",
            disabled,
            onChange: (event: { target: { value: string } }) => {
              setBoardId(event.target.value ? Number(event.target.value) : undefined);
              setPage(1);
            },
            style: { minHeight: 42, maxWidth: "100%", padding: "8px 10px", border: `1px solid ${COLORS.border}`,
              borderRadius: 6, backgroundColor: COLORS.surface, color: COLORS.text, fontSize: 13, fontFamily: "inherit" },
          }, createElement("option", { value: "" }, "전체 공지 게시판"),
          ...noticeBoards.map((board) => createElement("option", { key: board.id, value: board.id }, board.name))) : null}
          <TextInput accessibilityLabel="연결할 공지 검색" placeholder="공지 제목·내용 검색" placeholderTextColor={COLORS.muted}
            value={search} onChangeText={setSearch} onSubmitEditing={applySearch} editable={!disabled} style={styles.searchInput} />
          <ActionButton label="검색" icon="search-outline" tone="outline" disabled={disabled} onPress={applySearch} />
        </View>

        {notices.isPending ? <ActivityIndicator accessibilityLabel="공지 조회 중" style={styles.resultStatus} /> : null}
        {notices.isError ? (
          <View style={styles.actions}>
            <Text accessibilityRole="alert" style={styles.muted}>공지 목록을 불러오지 못했습니다.</Text>
            <ActionButton label="공지 다시 시도" tone="outline" disabled={disabled || notices.isFetching} onPress={() => void notices.refetch()} />
          </View>
        ) : null}
        {notices.isSuccess && !notices.data.data.length ? (
          <Text accessibilityLiveRegion="polite" style={[styles.muted, styles.resultStatus]}>
            {appliedSearch ? "검색 결과가 없습니다." : "연결할 수 있는 공지가 없습니다."}
          </Text>
        ) : null}
        {notices.data?.data.length ? <ScrollView style={styles.results}>
          {notices.data.data.map((post) => {
            const selected = value === post.id;
            return (
              <Pressable key={post.id} accessibilityRole="button" accessibilityLabel={`${post.title} 공지 선택`}
                aria-pressed={selected} accessibilityState={{ disabled }} disabled={disabled} onPress={() => selectNotice(post.id)}
                style={[styles.result, selected && styles.selectedResult, disabled && styles.disabled]}>
                <View style={styles.selectionText}>
                  <Text numberOfLines={2} style={styles.title}>{post.title}</Text>
                  <Text style={styles.muted}>{noticeMetadata(post, boards)}</Text>
                </View>
                <Text style={styles.resultAction}>{selected ? "선택됨" : "선택"}</Text>
              </Pressable>
            );
          })}
        </ScrollView> : null}

        {notices.data && (total > 0 || page > 1) ? (
          <View style={styles.pagination}>
            <Text style={styles.muted}>전체 {total}개</Text>
            <View style={styles.actions}>
              <ActionButton label="공지 이전" tone="outline" disabled={disabled || page <= 1 || notices.isFetching}
                onPress={() => setPage((current) => current - 1)} />
              <Text style={styles.muted}>{page} / {Math.max(pages, 1)}</Text>
              <ActionButton label="공지 다음" tone="outline" disabled={disabled || page >= pages || notices.isFetching}
                onPress={() => setPage((current) => current + 1)} />
              {page > Math.max(pages, 1) ? <ActionButton label="공지 첫 페이지" tone="outline" disabled={disabled} onPress={() => setPage(1)} /> : null}
            </View>
          </View>
        ) : null}
      </View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 8 },
  title: { color: COLORS.text, fontSize: 13, fontWeight: "600", lineHeight: 20 },
  muted: { color: COLORS.muted, fontSize: 12, lineHeight: 18 },
  selection: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 12, padding: 12, backgroundColor: COLORS.surfaceAlt, borderRadius: 8 },
  selectionText: { flex: 1, minWidth: 120, gap: 3 },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  toggle: { minHeight: 40, justifyContent: "center", paddingHorizontal: 12, borderRadius: 6, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface },
  disabled: { opacity: 0.5 },
  searchPanel: { padding: 12, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border, gap: 12 },
  searchInput: { flex: 1, minWidth: 160, minHeight: 42, borderWidth: 1, borderColor: COLORS.border, borderRadius: 6, paddingHorizontal: 10, color: COLORS.text },
  resultStatus: { paddingVertical: 12 },
  results: { maxHeight: 304 },
  result: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderBottomWidth: 1, borderColor: COLORS.border },
  selectedResult: { backgroundColor: COLORS.primary50 },
  resultAction: { color: COLORS.primary, fontSize: 12, fontWeight: "600" },
  pagination: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
});
