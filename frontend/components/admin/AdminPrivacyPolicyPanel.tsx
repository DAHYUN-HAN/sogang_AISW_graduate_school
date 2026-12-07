import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";

import { registrationApi } from "../../services/api";
import { useUserStore } from "../../stores/userStore";
import { decodePrivacyPolicyFile, validatePrivacyPolicyFile } from "../../utils/adminPrivacyPolicyFile";
import { apiErrorCode } from "../../utils/authValidation";
import { utcApiDateTimeToKoreaInput } from "../../utils/dateFormat";
import { pickLocalFiles } from "../../utils/mediaPicker";
import { createPrivacyConsentScreenDocument } from "../../utils/privacyPolicy";
import { AppText as Text } from "../AppTypography";
import { BOARD_WEB_COLORS as colors } from "./AdminBoardTheme";

const activePolicyKey = ["admin-registration-privacy-policy"] as const;
const legacyPolicyBody = createPrivacyConsentScreenDocument().sections
  .map(section => [section.title, section.body].filter(Boolean).join("\n"))
  .join("\n\n");

type PolicyDraft = { name: string; body: string; expectedVersion: string };
type Feedback = { message: string; error?: boolean };

function PolicyButton({ label, onPress, primary, disabled, expanded }: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  expanded?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, expanded }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, primary && styles.primaryButton, disabled && styles.disabled]}
    >
      <Text style={[styles.buttonLabel, primary && styles.primaryButtonLabel]}>{label}</Text>
    </Pressable>
  );
}

async function choosePolicyFile() {
  if (Platform.OS === "web") {
    const [file] = await pickLocalFiles({ accept: ".txt,text/plain" });
    if (!file) return null;
    validatePrivacyPolicyFile(file.name, file.size);
    return { name: file.name, body: decodePrivacyPolicyFile(file.name, new Uint8Array(await file.arrayBuffer())) };
  }

  const result = await DocumentPicker.getDocumentAsync({ type: "text/plain", copyToCacheDirectory: true });
  const file = result.assets?.[0];
  if (!file) return null;
  validatePrivacyPolicyFile(file.name, file.size);
  const response = await fetch(file.uri);
  if (!response.ok) throw new Error("파일을 읽지 못했습니다. 다시 선택해 주세요.");
  return { name: file.name, body: decodePrivacyPolicyFile(file.name, new Uint8Array(await response.arrayBuffer())) };
}

function PolicyBody({ body, label }: { body: string; label: string }) {
  return (
    <ScrollView nestedScrollEnabled accessibilityLabel={label} style={styles.document} contentContainerStyle={styles.documentContent}>
      <Text selectable style={styles.text}>{body}</Text>
    </ScrollView>
  );
}

export default function AdminPrivacyPolicyPanel() {
  const sessionGeneration = useUserStore(state => state.sessionGeneration);
  return <PolicyPanel key={sessionGeneration} sessionGeneration={sessionGeneration} />;
}

function PolicyPanel({ sessionGeneration }: { sessionGeneration: number }) {
  const queryClient = useQueryClient();
  const queryKey = [...activePolicyKey, sessionGeneration];
  const policyQuery = useQuery({ queryKey, queryFn: () => registrationApi.getAdminPrivacyPolicy(sessionGeneration) });
  const policy = policyQuery.data?.data;
  const [draft, setDraft] = useState<PolicyDraft | null>(null);
  const [showCurrent, setShowCurrent] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState<"choosing" | "publishing" | null>(null);
  const busyRef = useRef(false);
  const activeVersionChanged = Boolean(draft && policy && draft.expectedVersion !== policy.version);

  const choose = async () => {
    if (!policy || busyRef.current) return;
    busyRef.current = true;
    setBusy("choosing");
    setFeedback(null);
    try {
      const selected = await choosePolicyFile();
      if (sessionGeneration !== useUserStore.getState().sessionGeneration) return;
      if (selected) setDraft({ ...selected, expectedVersion: policy.version });
    } catch (error) {
      if (sessionGeneration !== useUserStore.getState().sessionGeneration) return;
      setDraft(null);
      setFeedback({ message: error instanceof Error ? error.message : "파일을 읽지 못했습니다. 다시 선택해 주세요.", error: true });
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const publish = async () => {
    if (!draft || busyRef.current || policyQuery.isError || activeVersionChanged) return;
    busyRef.current = true;
    setBusy("publishing");
    setFeedback(null);
    try {
      await queryClient.cancelQueries({ queryKey });
      if (sessionGeneration !== useUserStore.getState().sessionGeneration) return;
      const response = await registrationApi.publishPrivacyPolicy({ body: draft.body, expected_version: draft.expectedVersion }, sessionGeneration);
      if (sessionGeneration !== useUserStore.getState().sessionGeneration) return;
      queryClient.setQueryData(queryKey, response);
      setDraft(null);
      setShowCurrent(true);
      setFeedback({ message: "새 개인정보 처리방침이 신규 가입에 적용되었습니다." });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ["registration-options"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] }),
      ]);
    } catch (error) {
      if (sessionGeneration !== useUserStore.getState().sessionGeneration) return;
      if (apiErrorCode(error) === "PRIVACY_POLICY_VERSION_MISMATCH") {
        const latest = await policyQuery.refetch();
        if (!latest.isError && latest.data?.data.version === draft.expectedVersion) {
          setFeedback({ message: "현재 버전을 다시 확인하고 적용해 주세요.", error: true });
        }
      } else {
        setFeedback({ message: "처리방침을 적용하지 못했습니다. 다시 시도해 주세요.", error: true });
      }
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const confirmCurrentVersion = () => {
    if (!draft || !policy) return;
    setShowCurrent(true);
    setDraft({ ...draft, expectedVersion: policy.version });
    setFeedback(null);
  };

  return (
    <View style={styles.panel}>
      <View style={styles.group}>
        <Text accessibilityRole="header" style={styles.heading}>현재 적용된 개인정보 처리방침</Text>
        {policyQuery.isLoading ? (
          <ActivityIndicator color={colors.primary} accessibilityLabel="처리방침 불러오는 중" style={styles.activity} />
        ) : policyQuery.isError ? (
          <>
            <Text accessibilityRole="alert" style={styles.error}>현재 처리방침을 불러오지 못했습니다.</Text>
            <View style={styles.actions}>
              <PolicyButton label="다시 불러오기" onPress={() => void policyQuery.refetch()} />
            </View>
          </>
        ) : policy ? (
          <>
            <View style={styles.metadata}>
              <Text style={styles.text}>버전 {policy.version}</Text>
              <Text style={styles.muted}>
                적용 일시 {policy.body == null
                  ? policy.effective_at.slice(0, 16).replace("T", " ")
                  : `${utcApiDateTimeToKoreaInput(policy.effective_at).replace("T", " ")} (한국 시간)`}
              </Text>
            </View>
            <View style={styles.actions}>
              <PolicyButton
                label={showCurrent ? "현재 방침 접기" : "현재 방침 보기"}
                expanded={showCurrent}
                onPress={() => setShowCurrent(current => !current)}
              />
            </View>
            {showCurrent && <PolicyBody label="현재 적용된 방침 본문" body={policy.body ?? legacyPolicyBody} />}
          </>
        ) : null}
      </View>

      <View style={styles.group}>
        <Text accessibilityRole="header" style={styles.heading}>새 처리방침 업로드</Text>
        <Text style={styles.muted}>UTF-8 TXT 파일을 선택하고 본문을 확인한 뒤 적용하세요. 신규 가입 화면에 즉시 반영됩니다.</Text>
        <View style={styles.actions}>
          <PolicyButton label={busy === "choosing" ? "파일 읽는 중" : "TXT 파일 선택"} disabled={busy !== null || !policy || policyQuery.isError} onPress={() => void choose()} />
        </View>
        {feedback && (
          <Text accessibilityRole={feedback.error ? "alert" : undefined} accessibilityLiveRegion="polite" style={feedback.error ? styles.error : styles.text}>
            {feedback.message}
          </Text>
        )}
        {draft && (
          <View style={styles.group}>
            <Text accessibilityRole="header" style={styles.heading}>적용 전 미리보기</Text>
            <Text style={styles.muted}>{draft.name}</Text>
            <PolicyBody label="새 처리방침 본문 미리보기" body={draft.body} />
            {activeVersionChanged && !policyQuery.isError && (
              <Text accessibilityRole="alert" style={styles.error}>현재 버전이 바뀌었습니다. 변경된 버전을 확인해 주세요.</Text>
            )}
            <View style={styles.actions}>
              {activeVersionChanged && !policyQuery.isError && (
                <PolicyButton label="변경된 버전 확인" disabled={busy !== null} onPress={confirmCurrentVersion} />
              )}
              <PolicyButton label="선택 취소" disabled={busy !== null} onPress={() => { setDraft(null); setFeedback(null); }} />
              <PolicyButton
                label={busy === "publishing" ? "적용 중" : "업로드 및 적용"}
                primary
                disabled={busy !== null || policyQuery.isError || activeVersionChanged}
                onPress={() => void publish()}
              />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 24, maxWidth: 760 },
  group: { gap: 10 },
  heading: { color: colors.text, fontSize: 15, fontWeight: "600", lineHeight: 22 },
  text: { color: colors.text, fontSize: 13, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 21 },
  error: { color: "#B42318", fontSize: 13, lineHeight: 21 },
  metadata: { gap: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  activity: { alignSelf: "flex-start" },
  button: {
    minHeight: 42, justifyContent: "center", paddingHorizontal: 14, borderRadius: 6,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  primaryButton: { backgroundColor: colors.primary, borderColor: colors.primary },
  buttonLabel: { color: colors.text, fontSize: 13, fontWeight: "500" },
  primaryButtonLabel: { color: colors.surface, fontWeight: "600" },
  disabled: { opacity: 0.45 },
  document: { maxHeight: 360, borderWidth: 1, borderRadius: 6, borderColor: colors.border, backgroundColor: colors.subtle },
  documentContent: { padding: 16 },
});
