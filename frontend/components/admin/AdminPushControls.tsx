import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { adminApi } from "../../services/api";
import type { AdminPushAudienceMember, AdminPushNamedRecipient } from "../../types";
import { AppText as Text, AppTextInput as TextInput } from "../AppTypography";
import { ActionButton, Chip, COLORS } from "./AdminControls";

export const pushAdminStyles = StyleSheet.create({
  group: { gap: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  label: { color: COLORS.text, fontWeight: "600" },
  heading: { color: COLORS.text, fontWeight: "700", fontSize: 16 },
  muted: { color: COLORS.muted },
  input: {
    minHeight: 44, paddingVertical: 8, paddingHorizontal: 12, borderWidth: 1,
    borderColor: COLORS.border, borderRadius: 8, color: COLORS.text, backgroundColor: COLORS.surface,
  },
});

export function PushPager({ page, total, busy, onChange }: {
  page: number; total: number; busy: boolean; onChange: (page: number) => void;
}) {
  if (total < 2 && page <= 1) return null;
  return (
    <View style={[pushAdminStyles.row, { justifyContent: "flex-end" }]}>
      <ActionButton tone="outline" label="이전" disabled={page <= 1 || busy} onPress={() => onChange(Math.max(1, Math.min(page - 1, total)))} />
      <Text>{page > total ? `총 ${total}페이지` : `${page} / ${total}`}</Text>
      <ActionButton tone="outline" label="다음" disabled={page >= total || busy} onPress={() => onChange(page + 1)} />
    </View>
  );
}

export function PushAudiencePicker({ kind, ids, max, disabled, namedRecipient, savedRecipients, onChange }: {
  kind: "admins" | "all";
  ids: number[];
  max: number;
  disabled?: boolean;
  namedRecipient?: AdminPushNamedRecipient;
  savedRecipients?: AdminPushNamedRecipient[];
  onChange: (ids: number[], member?: AdminPushAudienceMember) => void;
}) {
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [knownNames, setKnownNames] = useState<Record<number, string>>({});
  const search = useDeferredValue(term.trim());
  const audience = useQuery({
    queryKey: ["admin-push-audience", kind, search, page],
    queryFn: () => adminApi.getPushAudience({ kind, search: search || undefined, page, size: 10 }),
  });
  const members = audience.data?.data ?? [];
  const savedNames = new Map(savedRecipients?.map(({ id, nickname }) => [id, nickname]));
  const toggle = (member: AdminPushAudienceMember) => {
    setKnownNames((previous) => ({ ...previous, [member.id]: member.nickname }));
    onChange(ids.includes(member.id) ? ids.filter((id) => id !== member.id) : [...ids, member.id], member);
  };

  return (
    <View style={pushAdminStyles.group}>
      <Text style={pushAdminStyles.label}>선택 {ids.length}명</Text>
      {ids.length > 0 && (
        <View style={pushAdminStyles.row}>
          {ids.map((id) => {
            const name = savedNames.get(id)
              || knownNames[id]
              || (namedRecipient?.id === id ? namedRecipient.nickname : undefined)
              || members.find((member) => member.id === id)?.nickname
              || `회원 #${id}`;
            return (
              <Chip
                key={id}
                label={`${name} ×`}
                onPress={disabled ? undefined : () => onChange(ids.filter((value) => value !== id))}
                active
              />
            );
          })}
        </View>
      )}
      <TextInput
        accessibilityLabel={kind === "admins" ? "활성 관리자 검색" : "활성 회원 검색"}
        value={term}
        onChangeText={(value) => { setTerm(value); setPage(1); }}
        placeholder="닉네임 또는 아이디 검색"
        style={pushAdminStyles.input}
        editable={!disabled}
      />
      {audience.isPending && <ActivityIndicator accessibilityLabel="발송 대상 조회 중" />}
      {audience.isError && <ActionButton label="대상 조회 다시 시도" tone="outline" onPress={() => void audience.refetch()} />}
      {audience.isSuccess && !members.length && <Text style={pushAdminStyles.muted}>검색한 조건에 맞는 활성 계정이 없습니다.</Text>}
      {members.map((member) => {
        const checked = ids.includes(member.id);
        const blocked = Boolean(disabled) || (!checked && ids.length >= max);
        return (
          <Pressable
            key={member.id}
            accessibilityRole="checkbox"
            accessibilityState={{ checked, disabled: blocked }}
            aria-checked={checked}
            disabled={blocked}
            onPress={() => toggle(member)}
            style={[pushAdminStyles.row, { alignSelf: "flex-start", minHeight: 34, opacity: blocked ? 0.5 : 1 }]}
          >
            <Text>{checked ? "☑" : "☐"}</Text>
            <Text>{member.nickname}</Text>
            <Text style={pushAdminStyles.muted}>{member.username} · {member.role === "admin" ? "관리자" : "회원"}</Text>
          </Pressable>
        );
      })}
      <PushPager page={page} total={audience.data?.pagination?.total_pages ?? 1} busy={audience.isFetching} onChange={setPage} />
    </View>
  );
}
