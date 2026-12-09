import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../AppTypography";
import { ActionButton, COLORS } from "./AdminControls";

type SavedCouncil = { title: string; intro: string };

export type AdminCurrentCouncilArchiveProps = {
  available: boolean;
  disabled?: boolean;
  savedCouncil?: SavedCouncil;
  onArchive: (councilNumber: number) => Promise<boolean>;
};

const councilNumberInText = /제\s*(\d+)\s*대|(?:^|[^\p{L}\p{N}])(\d+)\s*대\s*원우회/gu;

function readCouncilNumber(input: string) {
  const value = input.trim();
  if (!/^\d{1,4}$/.test(value)) return null;
  const number = Number(value);
  return number > 0 ? number : null;
}

function inferCouncilNumber({ title, intro }: SavedCouncil) {
  const numbers = new Set<number>();
  for (const text of [title, intro]) {
    for (const match of text.matchAll(councilNumberInText)) {
      const number = readCouncilNumber(match[1] ?? match[2]);
      if (number !== null) numbers.add(number);
    }
  }
  return numbers.size === 1 ? String([...numbers][0]) : "";
}

export default function AdminCurrentCouncilArchive({
  available, disabled, savedCouncil, onArchive,
}: AdminCurrentCouncilArchiveProps) {
  const [draft, setDraft] = useState<{ council: SavedCouncil; number: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const operation = useRef(false);

  const review = draft?.council === savedCouncil ? draft : null;

  if (!available || !savedCouncil) return null;
  if (!review) {
    return (
      <ActionButton
        icon="archive-outline"
        tone="outline"
        label="역대 원우회로 보내기"
        disabled={disabled || saving}
        onPress={() => {
          if (disabled || operation.current) return;
          setError(false);
          setDraft({ council: savedCouncil, number: inferCouncilNumber(savedCouncil) });
        }}
      />
    );
  }

  const councilNumber = readCouncilNumber(review.number);
  const archive = async () => {
    if (disabled || councilNumber === null || operation.current) return;
    operation.current = true;
    setSaving(true);
    setError(false);
    try {
      if (await onArchive(councilNumber)) setDraft(current => current === review ? null : current);
    } catch {
      setError(true);
    } finally {
      operation.current = false;
      setSaving(false);
    }
  };

  return (
    <View style={styles.review}>
      <Text accessibilityRole="header" style={styles.title}>역대 원우회 이동 확인</Text>
      <Text style={styles.description}>
        이동하면 현재 원우회 소개가 비워집니다. 소개글, 사진, 목록 표시 문구, 임원 정보는 역대 원우회에 보관됩니다.
      </Text>
      <Text style={styles.label}>옮길 원우회 대수</Text>
      <TextInput
        accessibilityLabel="옮길 원우회 대수"
        value={review.number}
        onChangeText={number => setDraft({ ...review, number })}
        placeholder="예: 30"
        placeholderTextColor={COLORS.muted}
        inputMode="numeric"
        editable={!saving && !disabled}
        style={styles.input}
      />
      {review.number.trim() !== "" && councilNumber === null &&
        <Text accessibilityRole="alert" style={styles.error}>1부터 9999 사이의 정수를 입력해 주세요.</Text>}
      {error && <Text accessibilityRole="alert" style={styles.error}>원우회를 이동하지 못했습니다. 다시 시도해 주세요.</Text>}
      <View style={styles.actions}>
        <ActionButton label="취소" tone="outline" disabled={saving} onPress={() => {
          if (!operation.current) setDraft(null);
        }} />
        <ActionButton
          label={saving ? "이동 중" : "이동 확정"}
          icon="archive-outline"
          disabled={Boolean(disabled) || councilNumber === null || saving}
          onPress={() => void archive()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  review: { gap: 8, maxWidth: 540, padding: 12, borderRadius: 6, borderWidth: 1, borderColor: COLORS.border },
  title: { color: COLORS.text, fontSize: 15, fontWeight: "600" },
  description: { color: COLORS.muted, fontSize: 13, lineHeight: 20 },
  label: { color: COLORS.text, fontSize: 13, fontWeight: "500" },
  input: {
    minHeight: 40, width: 150, maxWidth: "100%", fontSize: 13, paddingHorizontal: 10,
    color: COLORS.text, borderColor: COLORS.border, borderWidth: 1, borderRadius: 6,
  },
  error: { color: COLORS.error, fontSize: 13, lineHeight: 20 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
